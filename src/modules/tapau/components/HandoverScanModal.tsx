// The buddy scans each student's handover QR at the meeting point.
import React, { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { supabase } from '../../../lib/supabase';
import { parseHandoverCode, rm } from '../codes';
import { Button, C, CardLabel, Field, R, S, Sheet, t } from '../../../ui';

interface Props {
    visible: boolean;
    onClose: () => void;
    onDelivered: () => void;
}

interface Preview { code: string; name: string; item_name: string; amount_due: number }

export default function HandoverScanModal({ visible, onClose, onDelivered }: Props) {
    const [permission, requestPermission] = useCameraPermissions();
    const [typed, setTyped] = useState('');
    const [busy, setBusy] = useState(false);
    const [preview, setPreview] = useState<Preview | null>(null);
    const [done, setDone] = useState<{ name: string; bonus: number } | null>(null);
    const lock = useRef(false); // the camera fires many times a second, faster than state updates

    useEffect(() => {
        if (visible) reset();
    }, [visible]);

    function reset() {
        lock.current = false;
        setTyped('');
        setPreview(null);
        setDone(null);
    }

    function fail(title: string, message: string) {
        Alert.alert(title, message, [{ text: 'OK', onPress: () => { lock.current = false; } }], { cancelable: false });
    }

    async function lookup(raw: string) {
        if (lock.current) return;
        lock.current = true;
        const code = parseHandoverCode(raw);
        if (!code) {
            fail('Not a handover QR', 'Ask the student to open the Pass tab and tap "Show handover QR".');
            return;
        }
        setBusy(true);
        const { data, error } = await supabase.rpc('lookup_tapau_handover', { p_code: code });
        setBusy(false);
        if (error) {
            fail('Cannot hand over', error.message);
            return;
        }
        const d = data as Omit<Preview, 'code'>;
        setPreview({ ...d, amount_due: Number(d.amount_due), code });
    }

    async function confirm() {
        if (!preview) return;
        setBusy(true);
        // Tapping "Got RM…" is the buddy's confirmation that they were paid back
        const { data, error } = await supabase.rpc('confirm_tapau_handover', { p_code: preview.code, p_paid: true });
        setBusy(false);
        if (error) {
            setPreview(null);
            fail('Cannot hand over', error.message);
            return;
        }
        setPreview(null);
        setDone(data as { name: string; bonus: number });
        onDelivered();
    }

    const typing = typed.trim().length > 0;
    return (
        <Sheet visible={visible} onClose={onClose}>
            <CardLabel icon={done ? 'checkmark-circle' : 'bag-handle'} label="Tapau Buddy" />
            {done ? (
                <>
                    <Text style={t.title}>Delivered to {done.name}</Text>
                    <Text style={t.body}>+{done.bonus} eco-points for you. Thank you for carrying!</Text>
                    <Button style={s.main} label="Scan next student" onPress={reset} />
                </>
            ) : preview ? (
                <>
                    <Text style={t.title}>{preview.item_name} for {preview.name}</Text>
                    <Text style={[t.body, { marginTop: S.xs }]}>
                        {preview.amount_due > 0
                            ? `Collect ${rm(preview.amount_due)} from ${preview.name} before you hand it over.`
                            : 'Nothing to pay back for this meal.'}
                    </Text>
                    <Button
                        style={s.main} loading={busy} onPress={confirm}
                        label={preview.amount_due > 0 ? `Got ${rm(preview.amount_due)}, hand over` : 'Hand over'}
                    />
                    <Button kind="outline" label="Scan a different QR" onPress={reset} disabled={busy} />
                </>
            ) : (
                <>
                    <Text style={[t.title, { marginBottom: S.md }]}>Scan the student's handover QR</Text>
                    {permission?.granted ? (
                        <View style={s.camera}>
                            <CameraView
                                style={{ flex: 1 }}
                                facing="back"
                                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                                onBarcodeScanned={busy ? undefined : ({ data }) => lookup(data)}
                            />
                        </View>
                    ) : (
                        <Button kind={typing ? 'outline' : 'main'} icon="camera-outline" label="Enable camera" onPress={requestPermission} />
                    )}
                    <View style={{ marginTop: S.lg }}>
                        <Field
                            label="Or type the code" placeholder="e.g. TH-1A2B3C" style={{ fontFamily: t.code.fontFamily }}
                            value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false}
                        />
                    </View>
                    {typing ? <Button style={{ marginTop: S.md }} label="Check code" onPress={() => lookup(typed)} loading={busy} /> : null}
                </>
            )}
            <Button style={{ marginTop: S.sm }} kind="quiet" label="Close" onPress={onClose} disabled={busy} />
        </Sheet>
    );
}

const s = StyleSheet.create({
    main: { marginTop: S.lg, marginBottom: S.sm },
    camera: { height: 280, borderRadius: R.control, overflow: 'hidden', backgroundColor: C.ink },
});
