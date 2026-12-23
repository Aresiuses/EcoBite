// Admin > Reports: missed handovers where the buddy and the student disagree.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { reasonLabel, when } from '../codes';
import { T, ts } from '../styles';
import { CaseReason } from '../types';

interface Dispute {
    member_id: string;
    item_name: string;
    meeting_point: string;
    collected_at: string;
    handover_by: string;
    buddy: string;
    student: string;
    reason: CaseReason | null;
    note: string | null;
    chat: { name: string; body: string; at: string }[];
}

interface Props { refreshing: boolean; onDecided: () => void }

export default function AdminTapauDisputes({ refreshing, onDecided }: Props) {
    const [rows, setRows] = useState<Dispute[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [openChat, setOpenChat] = useState<string | null>(null);

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc('admin_tapau_disputes');
        if (error) console.warn('[tapau] disputes failed:', error.message);
        else setRows((data ?? []) as Dispute[]);
        setLoaded(true);
    }, []);

    useEffect(() => {
        if (!refreshing) load();
    }, [refreshing, load]);

    function decide(d: Dispute, decision: 'accept' | 'reject' | 'buddy', title: string, body: string) {
        Alert.alert(title, body, [
            { text: 'Back', style: 'cancel' },
            {
                text: 'Confirm',
                onPress: async () => {
                    const { error } = await supabase.rpc('admin_decide_tapau_dispute', { p_member_id: d.member_id, p_decision: decision });
                    if (error) Alert.alert('Could not save', error.message);
                    load();
                    onDecided();
                },
            },
        ]);
    }

    if (!loaded) return null;
    if (rows.length === 0) return <Text style={{ color: T.muted, fontSize: 14, marginBottom: 20 }}>No disputes are waiting.</Text>;
    return (
        <View style={{ marginBottom: 16 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: T.text, marginBottom: 8 }}>Tapau Buddy disputes</Text>
            {rows.map((d) => (
                <View key={d.member_id} style={ts.card}>
                    <Text style={ts.memberName}>{d.item_name} at {d.meeting_point}</Text>
                    <Text style={ts.small}>Buddy: {d.buddy} · Student: {d.student}</Text>
                    <Text style={ts.small}>Collected {when(d.collected_at)} · handover by {when(d.handover_by)}</Text>
                    <Text style={ts.body}>Student says: {d.reason ? reasonLabel(d.reason) : 'no reason'}{d.note ? `. "${d.note}"` : ''}</Text>
                    {d.chat.length > 0 ? (
                        <TouchableOpacity onPress={() => setOpenChat(openChat === d.member_id ? null : d.member_id)} hitSlop={8}>
                            <Text style={{ color: T.purple, fontWeight: '700', marginTop: 8 }}>
                                {openChat === d.member_id ? 'Hide chat' : `Read their chat (${d.chat.length})`}
                            </Text>
                        </TouchableOpacity>
                    ) : <Text style={ts.small}>They didn't use the chat.</Text>}
                    {openChat === d.member_id ? d.chat.map((c, i) => (
                        <Text key={i} style={ts.small}>{when(c.at)} · {c.name}: {c.body}</Text>
                    )) : null}
                    <TouchableOpacity style={ts.btn} onPress={() => decide(d, 'accept', 'Accept the reason?', 'No penalty, or a warning if the student already missed another handover in the last 30 days.')}>
                        <Text style={ts.btnText}>Accept the reason</Text>
                    </TouchableOpacity>
                    <View style={ts.row}>
                        <TouchableOpacity style={[ts.ghost, { flex: 1 }]} onPress={() => decide(d, 'reject', 'Reject the reason?', `This counts as an offence. ${d.student} can't reserve food until they pay the buddy back, plus 3 days (7 for a second offence).`)}>
                            <Text style={ts.danger}>Student at fault</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={[ts.ghost, { flex: 1 }]} onPress={() => decide(d, 'buddy', 'Buddy at fault?', `This counts as an offence. ${d.buddy} can't reserve food for 3 days (7 for a second offence). The student owes nothing.`)}>
                            <Text style={ts.danger}>Buddy at fault</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            ))}
        </View>
    );
}
