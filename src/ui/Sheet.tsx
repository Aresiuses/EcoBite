// Sheet: bottom sheet on a phone, centred dialog in a wide browser. Scrolls when it is taller than the screen.
// FullSheet: covers the whole screen, with a Back button, for reading, chatting and long forms.
import React, { useEffect } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { sheetOpened } from '../lib/alertQueue';
import BannerHost from './BannerHost';
import Button from './Button';
import { C, R, S, WIDE, page, t } from './theme';

/** Keeps an open pop-up in front of a sheet that opens after it. */
const useBelowAlerts = (visible: boolean) => useEffect(() => { if (visible) sheetOpened(); }, [visible]);

interface Props {
    visible: boolean;
    onClose: () => void; // the phone's back button and the Esc key
    children: React.ReactNode;
    tone?: 'plain' | 'tray';
    top?: React.ReactNode; // stays in place while the rest scrolls
}

export default function Sheet({ visible, onClose, children, tone = 'plain', top }: Props) {
    const wide = useWindowDimensions().width >= WIDE;
    useBelowAlerts(visible);
    return (
        <Modal visible={visible} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onClose}>
            <KeyboardAvoidingView style={[s.backdrop, wide && s.backdropWide]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
                <View style={[s.sheet, wide && s.sheetWide, tone === 'tray' && { backgroundColor: C.tray }]}>
                    {top ? <View style={s.top}>{top}</View> : null}
                    <ScrollView contentContainerStyle={[s.content, !!top && { paddingTop: 0 }]} keyboardShouldPersistTaps="handled">{children}</ScrollView>
                </View>
            </KeyboardAvoidingView>
            <BannerHost closeSheet={onClose} />
        </Modal>
    );
}

interface FullProps {
    visible: boolean;
    onClose: () => void;
    title?: string; // leave out when the content starts with its own heading
    sub?: string;
    children: React.ReactNode;
}

export function FullSheet({ visible, onClose, title, sub, children }: FullProps) {
    useBelowAlerts(visible);
    return (
        <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
            <KeyboardAvoidingView style={s.full} behavior="padding">
                <View style={s.fullHead}>
                    <Button kind="quiet" icon="arrow-back" label="Back" onPress={onClose} style={{ alignSelf: 'flex-start' }} />
                    {title ? <Text style={t.title} numberOfLines={2} accessibilityRole="header">{title}</Text> : null}
                    {sub ? <Text style={t.body} numberOfLines={2}>{sub}</Text> : null}
                </View>
                {children}
            </KeyboardAvoidingView>
            <BannerHost closeSheet={onClose} />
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
    top: { paddingHorizontal: S.lg, paddingTop: S.lg },
    full: {
        flex: 1, backgroundColor: C.ground,
        paddingTop: Platform.OS === 'web' ? S.sm : Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 44, // clear of the status bar
    },
    fullHead: { ...page, paddingHorizontal: S.lg, paddingBottom: S.md },
    qr: { alignSelf: 'center', backgroundColor: '#FFFFFF', padding: S.xl, borderRadius: R.control },
    code: { textAlign: 'center', marginTop: S.md },
});
