// Student: why I missed the handover, or why I can't come.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import Chip from '../../student/components/Chip';
import { REASONS } from '../codes';
import { ts } from '../styles';
import { CaseReason } from '../types';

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
        <Modal visible={!!target} transparent animationType="slide" onRequestClose={onClose}>
            <KeyboardAvoidingView style={ts.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
                <View style={ts.sheet}>
                    <Text style={ts.kicker}>TAPAU BUDDY</Text>
                    <Text style={ts.title}>Why can't you collect your {target?.item_name ?? 'meal'}?</Text>
                    <Text style={ts.body}>{target?.other_name} will see your reason. If they dispute it, an EcoBite admin decides.</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 14 }}>
                        {REASONS.map((r) => <Chip key={r.value} label={r.label} active={reason === r.value} onPress={() => setReason(r.value)} />)}
                    </View>
                    <TextInput
                        style={ts.input} value={note} onChangeText={setNote} maxLength={200} multiline
                        placeholder={reason === 'other' ? 'Explain in a few words' : 'Add a note (optional)'}
                    />
                    <Text style={ts.small}>
                        {reason === 'buddy_absent'
                            ? 'Only choose this if you were at the meeting point. A false claim counts as an offence: no food reservations for 3 days.'
                            : "You still pay your buddy back, and you can't reserve any food until they confirm it. If your reason is accepted, there is no extra waiting time."}
                    </Text>
                    <TouchableOpacity style={[ts.btn, !ready && { opacity: 0.5 }]} onPress={send} disabled={!ready || sending}>
                        {sending ? <ActivityIndicator color="#fff" /> : <Text style={ts.btnText}>Send reason</Text>}
                    </TouchableOpacity>
                    <TouchableOpacity style={ts.ghost} onPress={onClose} disabled={sending}><Text style={ts.ghostText}>Back</Text></TouchableOpacity>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}
