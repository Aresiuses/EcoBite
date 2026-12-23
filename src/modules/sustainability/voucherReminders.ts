// v1.2: remind students before a reward voucher expires (2 days before and 1 day before).
// Uses LOCAL notifications scheduled on the phone (expo-notifications), which work in Expo Go.
// The schedule is rebuilt from the database every time it's synced, so used or expired
// vouchers never trigger a reminder.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { supabase } from '../../lib/supabase';

const CHANNEL_ID = 'voucher-reminders';
const KIND = 'voucher-reminder';
const DAY_MS = 24 * 60 * 60 * 1000;

// Show reminders as a banner even when the app is open
Notifications.setNotificationHandler({
    handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
    }),
});

let channelReady = false;

async function ensureChannel() {
    if (channelReady || Platform.OS !== 'android') return;
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Voucher reminders',
        description: 'Reminders before your EcoBite reward vouchers expire',
        importance: Notifications.AndroidImportance.HIGH,
    });
    channelReady = true;
}

/** Asks for notification permission once (Android 13+ needs the channel first). Returns true if allowed. */
export async function ensureReminderPermission(): Promise<boolean> {
    try {
        await ensureChannel();
        const current = await Notifications.getPermissionsAsync();
        if (current.granted) return true;
        if (!current.canAskAgain) return false;
        const asked = await Notifications.requestPermissionsAsync({
            ios: { allowAlert: true, allowBadge: false, allowSound: true },
        });
        return asked.granted;
    } catch (e) {
        console.warn('[reminders] permission failed:', e);
        return false;
    }
}

/** Avoid waking students at night: move a reminder that lands 10pm–8am to 9am that day. */
function friendlyTime(t: number): number {
    const d = new Date(t);
    const h = d.getHours();
    if (h >= 22 || h < 8) {
        d.setHours(9, 0, 0, 0);
    }
    return d.getTime();
}

interface OpenVoucher {
    redemption_code: string;
    expires_at: string;
    collect_scope: string | null;
    reward_store: { title: string | null } | null;
    collect_vendor: { stall_name: string } | { stall_name: string }[] | null;
}

/**
 * Rebuilds the reminder schedule for the signed-in student's unused, unexpired vouchers.
 * Safe to call often (on app open, after redeeming, after a voucher is used).
 */
export async function syncVoucherReminders(studentId: string): Promise<void> {
    try {
        const allowed = await ensureReminderPermission();

        // Clear our old reminders (leave any other notifications alone)
        const scheduled = await Notifications.getAllScheduledNotificationsAsync();
        await Promise.all(
            scheduled
                .filter((n) => (n.content.data as { kind?: string } | undefined)?.kind === KIND)
                .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier))
        );
        if (!allowed) return;

        const { data, error } = await supabase
            .from('reward_redemptions')
            .select('redemption_code, expires_at, collect_scope, reward_store(title), collect_vendor:vendors!reward_redemptions_collect_vendor_id_fkey(stall_name)')
            .eq('student_id', studentId)
            .neq('status', 'used')
            .not('expires_at', 'is', null)
            .gt('expires_at', new Date().toISOString());
        if (error) {
            console.warn('[reminders] load vouchers failed:', error.message);
            return;
        }

        const now = Date.now();
        for (const v of (data ?? []) as unknown as OpenVoucher[]) {
            const expires = new Date(v.expires_at).getTime();
            const title = v.reward_store?.title ?? 'reward voucher';
            const cv = Array.isArray(v.collect_vendor) ? v.collect_vendor[0] : v.collect_vendor;
            const where = v.collect_scope === 'partner_stall' || v.collect_scope === 'offering_stall'
                ? `Collect it at ${cv?.stall_name ?? 'your partner stall'}`
                : 'Use it at any EcoBite vendor';

            const reminders = [
                { key: '2d', at: friendlyTime(expires - 2 * DAY_MS), title: `⏰ 2 days left: ${title}`, body: `${where} before it expires. Code ${v.redemption_code}.` },
                { key: '1d', at: friendlyTime(expires - 1 * DAY_MS), title: `⚠️ Last day tomorrow: ${title}`, body: `Your voucher expires in about 1 day. ${where} as soon as possible. Code ${v.redemption_code}.` },
            ];

            for (const r of reminders) {
                if (r.at <= now + 60_000) continue; // already passed
                await Notifications.scheduleNotificationAsync({
                    identifier: `voucher-${v.redemption_code}-${r.key}`,
                    content: {
                        title: r.title,
                        body: r.body,
                        data: { kind: KIND, code: v.redemption_code },
                    },
                    trigger: {
                        type: Notifications.SchedulableTriggerInputTypes.DATE,
                        date: new Date(r.at),
                        channelId: CHANNEL_ID,
                    },
                });
            }
        }
    } catch (e) {
        // Reminders are a nice-to-have: never break the app because of them
        console.warn('[reminders] sync failed:', e);
    }
}

/** Calls onOpen when the student taps a voucher reminder. Returns an unsubscribe function. */
export function onVoucherReminderTapped(onOpen: (code: string) => void): () => void {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
        const data = response.notification.request.content.data as { kind?: string; code?: string } | undefined;
        if (data?.kind === KIND && data.code) onOpen(data.code);
    });
    return () => sub.remove();
}

/** Vouchers that expire within 2 days (for the in-app banner, in case notifications are off). */
export async function loadExpiringVouchers(studentId: string): Promise<{ code: string; title: string; expiresAt: string }[]> {
    const soon = new Date(Date.now() + 2 * DAY_MS).toISOString();
    const { data, error } = await supabase
        .from('reward_redemptions')
        .select('redemption_code, expires_at, reward_store(title)')
        .eq('student_id', studentId)
        .neq('status', 'used')
        .gt('expires_at', new Date().toISOString())
        .lte('expires_at', soon)
        .order('expires_at', { ascending: true });
    if (error) {
        console.warn('[reminders] expiring vouchers failed:', error.message);
        return [];
    }
    return ((data ?? []) as unknown as { redemption_code: string; expires_at: string; reward_store: { title: string | null } | null }[])
        .map((r) => ({ code: r.redemption_code, title: r.reward_store?.title ?? 'Reward voucher', expiresAt: r.expires_at }));
}
