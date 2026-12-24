// Student: why I missed the handover, or why I can't come.
import React, { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { REASONS } from '../codes';
import { CaseReason } from '../types';
import { Button, CardLabel, Field, IconLine, Radio, S, Sheet, t } from '../../../ui';

export interface ExplainTarget { member_id: string; other_name: string; item_name: string }

interface Props {
    target: ExplainTarget | null; // null = closed
    onClose: () => void;
    onSent: () => void;
}

export default function ExplainModal({ target, onClose, onSent }: Props) {
    const [reason, setReason] = useState<CaseReason | null>(null);
    const [note, setNote] = useState('');
    const [sending, setSending] = useState(false);

    useEffect(() => {
        setReason(null);
        setNote('');
    }, [target?.member_id]);

    async function send() {
        if (!target || !reason) return;
        setSending(true);
        const { error } = await supabase.rpc('explain_tapau_miss', { p_member_id: target.member_id, p_reason: reason, p_note: note.trim() || null });
        setSending(false);
        if (error) {
            Alert.alert('Could not send', error.message);
            return;
        }
        onSent();
        onClose();
    }

    const ready = !!reason && (reason !== 'other' || note.trim().length >= 5);
    return (
        <Sheet visible={!!target} onClose={onClose}>
            <CardLabel icon="bag-handle" label="Tapau Buddy" />
            <Text style={t.title} accessibilityRole="header">Why can't you collect your {target?.item_name ?? 'meal'}?</Text>
            <Text style={[t.body, { marginTop: S.xs, marginBottom: S.lg }]}>
                {target?.other_name} will see your reason. If they dispute it, an EcoBite admin decides.
            </Text>
            {REASONS.map((r) => <Radio key={r.value} label={r.label} on={reason === r.value} onPress={() => setReason(r.value)} />)}
            <Field
                label={reason === 'other' ? 'Explain in a few words' : 'Add a note (optional)'}
                value={note} onChangeText={setNote} maxLength={200} multiline
            />
            <View style={{ marginTop: S.md }}>
                <IconLine icon="alert-circle-outline">
                    {reason === 'buddy_absent'
                        ? 'Only choose this if you were at the meeting point. A false claim counts as an offence: no food reservations for 3 days.'
                        : "You still pay your buddy back, and you can't reserve any food until they confirm it. If your reason is accepted, there is no extra waiting time."}
                </IconLine>
            </View>
            <View style={{ gap: S.sm, marginTop: S.lg }}>
                <Button label="Send reason" onPress={send} loading={sending} disabled={!ready} />
                <Button kind="quiet" label="Back" onPress={onClose} disabled={sending} />
            </View>
        </Sheet>
    );
}
