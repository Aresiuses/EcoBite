// Bottom sheet on a phone, centred dialog in a wide browser. Scrolls when it is taller than the screen.
import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { C, R, S, WIDE, t } from './theme';

interface Props {
    visible: boolean;
    onClose: () => void; // the phone's back button and the Esc key
    children: React.ReactNode;
    tone?: 'plain' | 'tray';
}

export default function Sheet({ visible, onClose, children, tone = 'plain' }: Props) {
    const wide = useWindowDimensions().width >= WIDE;
    return (
        <Modal visible={visible} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onClose}>
            <KeyboardAvoidingView style={[s.backdrop, wide && s.backdropWide]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <View style={[s.sheet, wide && s.sheetWide, tone === 'tray' && { backgroundColor: C.tray }]}>
                    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

/** Always a dark code on plain white, with a white margin around it, so any scanner can read it. */
export function QrPanel({ value, code }: { value: string; code?: string }) {
    return (
        <View style={{ marginVertical: S.lg }}>
            <View style={s.qr} accessible accessibilityRole="image" accessibilityLabel="QR code">
                <QRCode value={value} size={232} color="#000000" backgroundColor="#FFFFFF" />
            </View>
            {code ? <Text style={[t.code, s.code]}>{code}</Text> : null}
        </View>
    );
}

const s = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: C.backdrop, justifyContent: 'flex-end' },
    backdropWide: { justifyContent: 'center', alignItems: 'center', padding: S.xl },
    sheet: { backgroundColor: C.card, borderTopLeftRadius: R.sheet, borderTopRightRadius: R.sheet, maxHeight: '94%', overflow: 'hidden' },
    sheetWide: { width: 480, borderRadius: R.sheet },
    content: { padding: S.lg, paddingTop: S.xl, paddingBottom: S.xxl },
    qr: { alignSelf: 'center', backgroundColor: '#FFFFFF', padding: S.xl, borderRadius: R.control },
    code: { textAlign: 'center', marginTop: S.md },
});
