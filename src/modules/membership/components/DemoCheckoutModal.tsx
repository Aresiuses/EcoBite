// Demo checkout used for subscriptions and Pay Forward donations.
// No real money moves: it only records a DEMO payment through the RPC the caller passes in.
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { DemoMethod } from '../types';
import { DEMO_METHODS, rm } from '../utils';
import { LegalDocId } from '../legalContent';
import LegalDocModal from './LegalDocModal';
import { Button, C, Checkbox, IconName, Notice, Radio, S, Sheet, t } from '../../../ui';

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
    // Rendered inside this Sheet so it stacks correctly on iOS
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
        <Sheet
            visible={visible} onClose={onClose}
            top={<Notice icon="flask-outline" tone="warning" title="Demo payment" text="No real money is charged" />}
        >
            <Text style={t.title} accessibilityRole="header">{title}</Text>
            {subtitle ? <Text style={t.body}>{subtitle}</Text> : null}
            <Text style={[t.display, { marginTop: S.xs }]}>{rm(amount)}</Text>

            <Text style={styles.label}>Pay with</Text>
            {DEMO_METHODS.map((m) => (
                <Radio key={m.key} label={m.label} icon={m.icon as IconName} on={method === m.key} onPress={() => setMethod(m.key)} />
            ))}

            {requireAgreement ? (
                <Checkbox
                    on={agreed}
                    onPress={() => setAgreed(!agreed)}
                    label="I agree to the Terms & Conditions, User Agreement and Refund Policy, and I understand a subscription does not guarantee food will be available."
                >
                    <Text style={t.body}>
                        I agree to the{' '}
                        <Text style={styles.link} onPress={() => onOpenLegal('terms')}>Terms & Conditions</Text>,{' '}
                        <Text style={styles.link} onPress={() => onOpenLegal('agreement')}>User Agreement</Text> and{' '}
                        <Text style={styles.link} onPress={() => onOpenLegal('refund')}>Refund Policy</Text>, and I understand a
                        subscription does not guarantee food will be available.
                    </Text>
                </Checkbox>
            ) : null}

            {error ? <View style={{ marginTop: S.md }}><Notice icon="alert-circle-outline" tone="danger" live title={error} /></View> : null}

            <View style={styles.row}>
                <Button style={{ flex: 2 }} kind="outline" label="Cancel" onPress={onClose} disabled={paying} />
                <Button style={{ flex: 3 }} label={`Pay ${rm(amount)}`} onPress={pay} loading={paying} disabled={!canPay} />
            </View>
            <LegalDocModal docId={legalDoc} onClose={() => setLegalDoc(null)} />
        </Sheet>
    );
}

const styles = StyleSheet.create({
    label: { ...StyleSheet.flatten(t.strong), marginTop: S.lg, marginBottom: S.sm },
    link: { color: C.action, textDecorationLine: 'underline' },
    row: { flexDirection: 'row', gap: S.sm, marginTop: S.lg },
});
