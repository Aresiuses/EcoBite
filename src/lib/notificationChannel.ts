// Android needs a "channel" for notifications. On some phones Expo Go fails to create one
// (NullPointerException in setNotificationChannelAsync). A missing channel must never cost the student
// the notification itself, so on failure we return undefined and Expo uses its default channel.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

const ready: Record<string, Promise<string | undefined>> = {};
let queue: Promise<unknown> = Promise.resolve(); // create channels one at a time

export function ensureChannel(id: string, name: string, description?: string): Promise<string | undefined> {
    if (Platform.OS !== 'android') return Promise.resolve(undefined);
    if (!ready[id]) {
        ready[id] = queue.then(async () => {
            try {
                await Notifications.setNotificationChannelAsync(id, {
                    name,
                    ...(description ? { description } : {}),
                    importance: Notifications.AndroidImportance.HIGH,
                });
                return id;
            } catch (e) {
                console.log(`[notifications] channel "${id}" not available, using the default one:`, e instanceof Error ? e.message : e);
                return undefined;
            }
        });
        queue = ready[id];
    }
    return ready[id];
}
