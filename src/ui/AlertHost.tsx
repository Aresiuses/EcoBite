// EcoBite's own pop-up for every Alert.alert on Android, where the system one is a plain white box.
// iPhones keep their system pop-up; browsers use src/lib/webAlert.ts. The queue is in src/lib/alertQueue.ts.
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { Alert, AlertButton, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
    QueuedAlert, backButton, closeAlert, currentAlert, giveToSystem, hostAlerts, openedSheets, queueAlert, setSystemAlert, subscribeAlerts,
} from '../lib/alertQueue';
import Button from './Button';
import { C, R, S, t } from './theme';

const OWN_DIALOG = Platform.OS === 'android';
const SHOW_LIMIT_MS = 2000; // not on screen by then: use the system pop-up
const DOUBLE_TAP_MS = 400;  // a second tap this soon can't answer the pop-up that comes next
let answeredAt = 0;

if (OWN_DIALOG && Alert.alert !== queueAlert) {
    setSystemAlert(Alert.alert);
    Alert.alert = queueAlert;
}

function Dialog({ alert }: { alert: QueuedAlert }) {
    const shown = useRef(false);
    useEffect(() => {
        const timer = setTimeout(() => { if (!shown.current) giveToSystem(alert.id); }, SHOW_LIMIT_MS);
        return () => clearTimeout(timer);
    }, [alert.id]);

    const answer = (button: AlertButton | null) => {
        if (!button || Date.now() - answeredAt < DOUBLE_TAP_MS) return;
        answeredAt = Date.now();
        closeAlert(alert.id, button);
    };
    return (
        <Modal
            visible transparent animationType="fade"
            onShow={() => { shown.current = true; }}
            onRequestClose={() => answer(backButton(alert))}
        >
            <View style={s.backdrop}>
                <View style={s.box} accessibilityViewIsModal>
                    <ScrollView style={s.scroll}>
                        <Text style={t.title} accessibilityRole="header">{alert.title}</Text>
                        {alert.message ? <Text style={[t.body, { marginTop: S.sm }]}>{alert.message}</Text> : null}
                    </ScrollView>
                    <View style={s.buttons}>
                        {alert.buttons.map((b, i) => (
                            <Button
                                key={i} label={b.text ?? 'OK'} onPress={() => answer(b)}
                                kind={b.style === 'cancel' ? 'outline' : b.style === 'destructive' ? 'danger' : 'main'}
                            />
                        ))}
                    </View>
                </View>
            </View>
        </Modal>
    );
}

function Dialogs() {
    const alert = useSyncExternalStore(subscribeAlerts, currentAlert, currentAlert);
    const sheets = useSyncExternalStore(subscribeAlerts, openedSheets, openedSheets);
    useEffect(hostAlerts, []);
    // A new key opens a new window, which Android puts on top of everything else
    return alert ? <Dialog key={`${alert.id}-${sheets}`} alert={alert} /> : null;
}

/** If drawing ever fails, Dialogs is removed and its clean-up sends what is waiting to the system pop-up. */
export default class AlertHost extends React.Component<object, { failed: boolean }> {
    state = { failed: false };
    static getDerivedStateFromError() { return { failed: true }; }
    componentDidCatch(e: unknown) { console.warn('[alerts] using the system pop-up:', e); }
    render() { return OWN_DIALOG && !this.state.failed ? <Dialogs /> : null; }
}

const s = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: C.backdrop, justifyContent: 'center', alignItems: 'center', padding: S.lg },
    box: { width: '100%', maxWidth: 400, maxHeight: '100%', backgroundColor: C.card, borderRadius: R.sheet, padding: S.xl },
    scroll: { flexGrow: 0, flexShrink: 1 },
    buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: S.sm, marginTop: S.lg },
});
