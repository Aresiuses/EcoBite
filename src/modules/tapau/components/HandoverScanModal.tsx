// The buddy scans each student's handover QR at the meeting point.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { supabase } from '../../../lib/supabase';
import { parseHandoverCode, rm } from '../codes';
import { ts } from '../styles';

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

    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
            <KeyboardAvoidingView style={ts.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
                <View style={ts.sheet}>
                    <Text style={ts.kicker}>TAPAU BUDDY</Text>
                    {done ? (
                        <>
                            <Text style={ts.title}>✓ Delivered to {done.name}</Text>
                            <Text style={ts.body}>+{done.bonus} eco-points for you. Thank you for carrying!</Text>
                            <TouchableOpacity style={ts.btn} onPress={reset}><Text style={ts.btnText}>Scan next student</Text></TouchableOpacity>
                        </>
                    ) : preview ? (
                        <>
                            <Text style={ts.title}>{preview.item_name} for {preview.name}</Text>
                            <Text style={ts.body}>
                                {preview.amount_due > 0
                                    ? `Collect ${rm(preview.amount_due)} from ${preview.name} before you hand it over.`
                                    : 'Nothing to pay back for this meal.'}
                            </Text>
                            <TouchableOpacity style={ts.btn} onPress={confirm} disabled={busy}>
                                {busy ? <ActivityIndicator color="#fff" /> : (
                                    <Text style={ts.btnText}>
                                        {preview.amount_due > 0 ? `Got ${rm(preview.amount_due)}, hand over` : 'Hand over'}
                                    </Text>
                                )}
                            </TouchableOpacity>
                            <TouchableOpacity style={ts.ghost} onPress={reset} disabled={busy}><Text style={ts.ghostText}>Scan a different QR</Text></TouchableOpacity>
                        </>
                    ) : (
                        <>
                            <Text style={ts.title}>Scan the student's handover QR</Text>
                            {permission?.granted ? (
                                <View style={{ height: 260, borderRadius: 14, overflow: 'hidden', marginTop: 12, backgroundColor: '#0f172a' }}>
                                    <CameraView
                                        style={{ flex: 1 }}
                                        facing="back"
                                        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                                        onBarcodeScanned={busy ? undefined : ({ data }) => lookup(data)}
                                    />
                                </View>
                            ) : (
                                <TouchableOpacity style={ts.btn} onPress={requestPermission}><Text style={ts.btnText}>Enable camera</Text></TouchableOpacity>
                            )}
                            <TextInput
                                style={ts.input} value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false}
                                placeholder="Or type the code, e.g. TH-1A2B3C"
                            />
                            {typed.trim() ? (
                                <TouchableOpacity style={ts.btn} onPress={() => lookup(typed)} disabled={busy}>
                                    {busy ? <ActivityIndicator color="#fff" /> : <Text style={ts.btnText}>Check code</Text>}
                                </TouchableOpacity>
                            ) : null}
                        </>
                    )}
                    <TouchableOpacity style={ts.ghost} onPress={onClose} disabled={busy}><Text style={ts.ghostText}>Close</Text></TouchableOpacity>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}
