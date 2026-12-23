// Admin > Reports: suspended students asking for their account back, with everything needed to decide.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { reasonLabel, rm, when } from '../codes';
import { T, ts } from '../styles';
import { CaseReason } from '../types';

interface Appeal {
    appeal_id: string;
    name: string;
    email: string | null;
    desasiswa: string | null;
    message: string;
    sent_at: string;
    owed: number;
    delivered: number;
    earlier_appeals: number;
    history: { at: string; reason: string; demerits: number; item_name: string | null; student_reason: CaseReason | null; student_note: string | null }[];
}

interface Props { refreshing: boolean; onDecided: () => void }

export default function AdminTapauAppeals({ refreshing, onDecided }: Props) {
    const [rows, setRows] = useState<Appeal[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [notes, setNotes] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc('admin_tapau_appeals');
        if (error) console.warn('[tapau] appeals failed:', error.message);
        else setRows((data ?? []) as Appeal[]);
        setLoaded(true);
    }, []);

    useEffect(() => {
        if (!refreshing) load();
    }, [refreshing, load]);

    function decide(a: Appeal, approve: boolean) {
        const note = (notes[a.appeal_id] ?? '').trim();
        if (!approve && !note) {
            Alert.alert('Add a note first', 'Tell the student why the appeal is rejected.');
            return;
        }
        Alert.alert(
            approve ? `Reinstate ${a.name}?` : 'Reject this appeal?',
            approve
                ? `All offences are cleared.${Number(a.owed) > 0 ? ` They still owe a buddy ${rm(a.owed)}, so they can reserve again only after paying it back.` : ' They can reserve food again straight away.'}`
                : `${a.name} stays suspended, sees your note, and can appeal again after 3 days.`,
            [{ text: 'Back', style: 'cancel' }, {
                text: approve ? 'Reinstate' : 'Reject',
                style: approve ? 'default' : 'destructive',
                onPress: async () => {
                    setBusy(true);
                    const { error } = await supabase.rpc('admin_decide_tapau_appeal', { p_appeal_id: a.appeal_id, p_approve: approve, p_note: note || null });
                    setBusy(false);
                    if (error) Alert.alert('Could not save', error.message);
                    load();
                    onDecided();
                },
            }]
        );
    }

    if (!loaded) return null;
    if (rows.length === 0) return <Text style={{ color: T.muted, fontSize: 14, marginBottom: 20 }}>No student appeals are waiting.</Text>;
    return (
        <View style={{ marginBottom: 16 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: T.text, marginBottom: 8 }}>Student appeals ({rows.length})</Text>
            {rows.map((a) => (
                <View key={a.appeal_id} style={ts.card}>
                    <Text style={ts.memberName}>{a.name}{a.desasiswa ? ` · ${a.desasiswa}` : ''}</Text>
                    <Text style={ts.small}>{a.email} · sent {when(a.sent_at)}</Text>
                    <Text style={[ts.body, { fontSize: 15 }]}>"{a.message}"</Text>

                    <Text style={[ts.memberName, { marginTop: 12 }]}>Before you decide</Text>
                    <Text style={ts.small}>Owes a buddy: {Number(a.owed) > 0 ? rm(a.owed) : 'nothing'}</Text>
                    <Text style={ts.small}>Successful handovers: {a.delivered}</Text>
                    <Text style={ts.small}>Earlier appeals: {a.earlier_appeals}</Text>

                    <Text style={[ts.memberName, { marginTop: 12 }]}>Offences and warnings</Text>
                    {a.history.map((h, i) => (
                        <View key={i} style={{ marginTop: 4 }}>
                            <Text style={ts.small}>{when(h.at)} · {h.demerits >= 2 ? 'Offence' : 'Warning'}: {h.reason}{h.item_name ? ` (${h.item_name})` : ''}</Text>
                            {h.student_reason ? <Text style={ts.small}>   Their reason: {reasonLabel(h.student_reason)}{h.student_note ? `. "${h.student_note}"` : ''}</Text> : null}
                        </View>
                    ))}

                    <TextInput
                        style={[ts.input, { backgroundColor: '#fff', marginTop: 12 }]} multiline maxLength={300}
                        value={notes[a.appeal_id] ?? ''} onChangeText={(v) => setNotes((n) => ({ ...n, [a.appeal_id]: v }))}
                        placeholder="Note to the student (needed to reject)"
                    />
                    <View style={ts.row}>
                        <TouchableOpacity style={[ts.btn, { flex: 1 }]} disabled={busy} onPress={() => decide(a, true)}><Text style={ts.btnText}>Reinstate</Text></TouchableOpacity>
                        <TouchableOpacity style={[ts.btn, { flex: 1, backgroundColor: T.red }]} disabled={busy} onPress={() => decide(a, false)}><Text style={ts.btnText}>Reject</Text></TouchableOpacity>
                    </View>
                </View>
            ))}
        </View>
    );
}
