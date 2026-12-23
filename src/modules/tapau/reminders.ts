// Tapau Buddy reminders saved on the phone in advance, so they appear even when EcoBite is closed.
// They cannot carry news (chat messages, "food collected"): that needs remote push, which Expo Go lacks.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { ensureChannel } from '../../lib/notificationChannel';
import { planReminders } from './reminderPlan';
import { MyTapau } from './types';

const CHANNEL_ID = 'tapau-reminders';
const KIND = 'tapau-reminder';

let lastPlan: string | null = null;             // skip the work when nothing changed (state reloads every 30 s)
let queue: Promise<void> = Promise.resolve();    // one sync at a time, so two can't undo each other

async function replaceAll(mine: MyTapau | null): Promise<void> {
    if (Platform.OS === 'web') return; // browsers have no phone notifications
    const plan = mine ? planReminders(mine) : [];
    const signature = JSON.stringify(plan.map((r) => [r.id, r.at, r.title, r.body]));
    if (signature === lastPlan) return;
    try {
        const old = await Notifications.getAllScheduledNotificationsAsync();
        await Promise.all(old
            .filter((n) => (n.content.data as { kind?: string } | undefined)?.kind === KIND)
            .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
        if (plan.length > 0) {
            // The voucher reminders ask for permission when the student opens the app
            if (!(await Notifications.getPermissionsAsync()).granted) return; // try again on the next reload
            const channelId = await ensureChannel(CHANNEL_ID, 'Tapau Buddy reminders');
            for (const r of plan) {
                await Notifications.scheduleNotificationAsync({
                    identifier: `tapau-${r.id}`,
                    content: { title: r.title, body: r.body, data: { kind: KIND } },
                    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(r.at), channelId },
                });
            }
        }
        lastPlan = signature;
    } catch (e) {
        console.warn('[tapau] reminders failed:', e); // never break the app because of a reminder
    }
}

export function syncTapauReminders(mine: MyTapau): void {
    queue = queue.then(() => replaceAll(mine));
}

/** On log out, so the next person on this phone doesn't get them. */
export function clearTapauReminders(): void {
    queue = queue.then(() => replaceAll(null));
}

export function onTapauReminderTapped(onOpen: () => void): () => void {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
        const data = response.notification.request.content.data as { kind?: string } | undefined;
        if (data?.kind === KIND) onOpen();
    });
    return () => sub.remove();
}
