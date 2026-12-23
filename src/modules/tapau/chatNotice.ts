// A phone notification for a new chat message. Local only: it works while EcoBite is running,
// but not after the app has been closed (that needs remote push, which Expo Go does not support).
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { ensureChannel } from '../../lib/notificationChannel';

const CHANNEL_ID = 'tapau-chat';
const KIND = 'tapau-chat';

export async function notifyChat(runId: string, body: string): Promise<void> {
    if (Platform.OS === 'web') return; // browsers have no phone notifications
    try {
        const channelId = await ensureChannel(CHANNEL_ID, 'Tapau Buddy chat');
        // Permission is already asked for by the voucher reminders; never interrupt a handover to ask again
        if (!(await Notifications.getPermissionsAsync()).granted) return;
        await Notifications.scheduleNotificationAsync({
            identifier: `tapau-chat-${runId}`, // one notification per run, replaced by the newest message
            content: { title: '🛍️ Tapau Buddy', body, data: { kind: KIND, runId } },
            trigger: channelId ? { channelId } : null,
        });
    } catch (e) {
        console.warn('[tapau] chat notification failed:', e);
    }
}

export function onChatNoticeTapped(onOpen: (runId: string) => void): () => void {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
        const data = response.notification.request.content.data as { kind?: string; runId?: string } | undefined;
        if (data?.kind === KIND && data.runId) onOpen(data.runId);
    });
    return () => sub.remove();
}
