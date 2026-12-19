// Demo checkout used for subscriptions and Pay Forward donations.
// No real money moves: it only records a DEMO payment through the RPC the caller passes in.
import React, { useEffect, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DemoMethod } from '../types';
import { COLORS, DEMO_METHODS, rm } from '../utils';
import { LegalDocId } from '../legalContent';
import LegalDocModal from './LegalDocModal';

interface Props {
    visible: boolean;
    title: string;               // e.g. "EcoBite Monthly"
    subtitle?: string;           // e.g. "Chinese New Year 20% off"
    amount: number;
    requireAgreement?: boolean;  // subscriptions: must accept T&C + Refund Policy
    onPay: (method: DemoMethod) => Promise<string | null>; // returns an error message, or null when paid
    onClose: () => void;
}

export default function DemoCheckoutModal({
    visible, title, subtitle, amount, requireAgreement = false, onPay, onClose,
}: Props) {
    const [method, setMethod] = useState<DemoMethod>('demo_fpx');
    const [agreed, setAgreed] = useState(false);
    const [paying, setPaying] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // Rendered inside this Modal so it stacks correctly on iOS
    const [legalDoc, setLegalDoc] = useState<LegalDocId | null>(null);
    const onOpenLegal = (id: LegalDocId) => setLegalDoc(id);

    useEffect(() => {
        if (visible) {
            setAgreed(false);
            setError(null);
            setPaying(false);
        }
    }, [visible]);

    const canPay = !paying && (!requireAgreement || agreed);

    async function pay() {
        setPaying(true);
        setError(null);
        const err = await onPay(method);
        setPaying(false);
        if (err) setError(err);
    }

    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
            <View style={styles.backdrop}>
                <ScrollView style={styles.sheet} contentContainerStyle={{ paddingBottom: 12 }}>
                    <View style={styles.demoBanner}>
                        <Ionicons name="flask-outline" size={14} color={COLORS.amber} />
                        <Text style={styles.demoText}>DEMO PAYMENT · no real money is charged</Text>
                    </View>

                    <Text style={styles.title}>{title}</Text>
                    {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
                    <Text style={styles.amount}>{rm(amount)}</Text>

                    <Text style={styles.label}>Pay with</Text>
                    {DEMO_METHODS.map((m) => {
                        const on = method === m.key;
                        return (
                            <TouchableOpacity
                                key={m.key}
                                style={[styles.method, on && styles.methodOn]}
                                onPress={() => setMethod(m.key)}
                            >
                                <Ionicons name={m.icon as keyof typeof Ionicons.glyphMap} size={18} color={on ? COLORS.greenDark : COLORS.muted} />
                                <Text style={[styles.methodText, on && styles.methodTextOn]}>{m.label}</Text>
                                <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={18} color={on ? COLORS.green : COLORS.muted} />
                            </TouchableOpacity>
                        );
                    })}

                    {requireAgreement && (
                        <TouchableOpacity style={styles.agreeRow} onPress={() => setAgreed(!agreed)} activeOpacity={0.8}>
                            <Ionicons name={agreed ? 'checkbox' : 'square-outline'} size={20} color={agreed ? COLORS.green : COLORS.muted} />
                            <Text style={styles.agreeText}>
                                I agree to the{' '}
                                <Text style={styles.link} onPress={() => onOpenLegal('terms')}>Terms & Conditions</Text>,{' '}
                                <Text style={styles.link} onPress={() => onOpenLegal('agreement')}>User Agreement</Text> and{' '}
                                <Text style={styles.link} onPress={() => onOpenLegal('refund')}>Refund Policy</Text>, and I understand a
                                subscription does not guarantee food will be available.
                            </Text>
                        </TouchableOpacity>
                    )}

                    {!!error && <Text style={styles.error}>{error}</Text>}

                    <View style={styles.row}>
                        <TouchableOpacity style={styles.cancel} onPress={onClose} disabled={paying}>
                            <Text style={styles.cancelText}>Cancel</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={[styles.pay, !canPay && styles.payOff]} onPress={pay} disabled={!canPay}>
                            {paying ? <ActivityIndicator color="#fff" /> : <Text style={styles.payText}>Pay {rm(amount)}</Text>}
                        </TouchableOpacity>
                    </View>
                </ScrollView>
            </View>
            <LegalDocModal docId={legalDoc} onClose={() => setLegalDoc(null)} />
        </Modal>
    );
}

const styles = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: '90%' },
    demoBanner: {
        flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
        backgroundColor: COLORS.amberLight, borderRadius: 8, paddingVertical: 4, paddingHorizontal: 8, marginBottom: 10,
    },
    demoText: { fontSize: 11, fontWeight: '800', color: COLORS.amber },
    title: { fontSize: 18, fontWeight: '800', color: COLORS.text },
    subtitle: { fontSize: 13, color: COLORS.pink, fontWeight: '700', marginTop: 2 },
    amount: { fontSize: 30, fontWeight: '800', color: COLORS.greenDark, marginVertical: 8 },
    label: { fontSize: 13, fontWeight: '700', color: '#334155', marginTop: 4, marginBottom: 6 },
    method: {
        flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: COLORS.border,
        borderRadius: 10, padding: 12, marginBottom: 8,
    },
    methodOn: { borderColor: COLORS.green, backgroundColor: '#f0fdf4' },
    methodText: { flex: 1, fontSize: 14, color: COLORS.text },
    methodTextOn: { fontWeight: '700', color: COLORS.greenDark },
    agreeRow: { flexDirection: 'row', gap: 8, marginTop: 8, alignItems: 'flex-start' },
    agreeText: { flex: 1, fontSize: 12, color: '#334155', lineHeight: 18 },
    link: { color: COLORS.green, fontWeight: '700', textDecorationLine: 'underline' },
    error: { color: COLORS.red, fontSize: 13, marginTop: 10 },
    row: { flexDirection: 'row', gap: 10, marginTop: 16 },
    cancel: { flex: 1, padding: 13, borderRadius: 10, backgroundColor: '#f1f5f9', alignItems: 'center' },
    cancelText: { color: '#475569', fontWeight: '700' },
    pay: { flex: 2, padding: 13, borderRadius: 10, backgroundColor: COLORS.green, alignItems: 'center' },
    payOff: { backgroundColor: '#94a3b8' },
    payText: { color: '#fff', fontWeight: '800' },
});
