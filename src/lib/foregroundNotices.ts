// Decides what happens to a phone notification that arrives while EcoBite is open. The phone only asks
// this when the app is in the foreground; in the background it shows the notification without asking.
import * as Notifications from 'expo-notifications';
import { bannerFrom, showBanner } from './banner';

export async function handleNotification(n: Notifications.Notification): Promise<Notifications.NotificationBehavior> {
    const { identifier, content } = n.request;
    const banner = bannerFrom(identifier, content.title, content.body, content.data);
    const show = !(banner && showBanner(banner)); // our own banner took over, so no phone pop-up
    return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
}

Notifications.setNotificationHandler({ handleNotification });
