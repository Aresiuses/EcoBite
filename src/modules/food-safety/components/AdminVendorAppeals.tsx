// Admin > Appeals: stalls asking to reopen, with their points and recent food reports.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { when } from '../../tapau/codes';
import { T, ts } from '../../tapau/styles';
import { ISSUE_LABEL } from './DemeritStatusCard';

interface Appeal {
    appeal_id: string;
    stall_name: string;
    campus_hub: string | null;
    owner_email: string | null;
    message: string;
    sent_at: string;
    over_limit: boolean;
    points: number;
    suspend_at: number;
    open_reports: number;
    earlier_appeals: number;
    reports: { at: string; issue_type: string; description: string | null; status: string }[];
}

const STATUS: Record<string, string> = { open: 'not reviewed yet', upheld: 'upheld', dismissed: 'dismissed' };

interface Props { onDecided: () => void; onOpenReports: () => void }

export default function AdminVendorAppeals({ onDecided, onOpenReports }: Props) {
    const [rows, setRows] = useState<Appeal[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [notes, setNotes] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc('admin_vendor_appeals');
        if (error) console.warn('[food-safety] stall appeals failed:', error.message);
        else setRows((data ?? []) as Appeal[]);
        setLoaded(true);
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    function decide(a: Appeal, approve: boolean) {
        const note = (notes[a.appeal_id] ?? '').trim();
        if (!approve && !note) {
            Alert.alert('Add a note first', 'Tell the vendor why the appeal is rejected.');
            return;
        }
        const waiting = a.open_reports > 0
            ? `\n\n${a.open_reports} food ${a.open_reports === 1 ? 'report is' : 'reports are'} still not reviewed. Check Food reports first.` : '';
        Alert.alert(
            approve ? `Reopen ${a.stall_name}?` : 'Reject this appeal?',
            approve
                ? `The stall can publish again. ${a.over_limit ? 'Its demerit points restart from 0.' : `It keeps its ${a.points} demerit ${a.points === 1 ? 'point' : 'points'}.`}${waiting}`
                : `${a.stall_name} stays closed, sees your note, and can appeal again after 3 days.`,
            [{ text: 'Back', style: 'cancel' }, {
                text: approve ? 'Reopen stall' : 'Reject',
                style: approve ? 'default' : 'destructive',
                onPress: async () => {
                    setBusy(true);
                    const { error } = await supabase.rpc('admin_decide_vendor_appeal', { p_appeal_id: a.appeal_id, p_approve: approve, p_note: note || null });
                    setBusy(false);
                    if (error) Alert.alert('Could not save', error.message);
                    load();
                    onDecided();
                },
            }]
        );
    }

    if (!loaded) return null;
    return (
        <View style={{ marginBottom: 16 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: T.text, marginBottom: 8 }}>Stall appeals ({rows.length})</Text>
            {rows.length === 0 ? <Text style={{ color: T.muted, fontSize: 14, marginBottom: 12 }}>No stall appeals are waiting.</Text> : null}
            {rows.map((a) => (
                <View key={a.appeal_id} style={[ts.card, { backgroundColor: '#fff', borderColor: T.border }]}>
                    <Text style={ts.memberName}>{a.stall_name}{a.campus_hub ? ` · ${a.campus_hub}` : ''}</Text>
                    <Text style={ts.small}>{a.owner_email} · sent {when(a.sent_at)}</Text>
                    <Text style={[ts.body, { fontSize: 15 }]}>"{a.message}"</Text>

                    <Text style={[ts.memberName, { marginTop: 12 }]}>Before you decide</Text>
                    <Text style={ts.small}>{a.over_limit ? 'Suspended: demerit limit reached' : 'On hold: several students reported a problem'}</Text>
                    <Text style={ts.small}>Demerit points: {a.points} of {a.suspend_at}</Text>
                    <Text style={ts.small}>Earlier appeals: {a.earlier_appeals}</Text>
                    {a.open_reports > 0 ? (
                        <TouchableOpacity onPress={onOpenReports} accessibilityRole="button">
                            <Text style={[ts.danger, { fontSize: 13, marginTop: 6 }]}>
                                {a.open_reports} food {a.open_reports === 1 ? 'report is' : 'reports are'} not reviewed yet. Open Food reports ›
                            </Text>
                        </TouchableOpacity>
                    ) : null}

                    <Text style={[ts.memberName, { marginTop: 12 }]}>Food reports, last 90 days</Text>
                    {a.reports.length === 0 ? <Text style={ts.small}>None.</Text> : null}
                    {a.reports.map((r, i) => (
                        <Text key={i} style={ts.small}>
                            {when(r.at)} · {ISSUE_LABEL[r.issue_type] ?? r.issue_type} · {STATUS[r.status] ?? r.status}{r.description ? `. "${r.description}"` : ''}
                        </Text>
                    ))}

                    <TextInput
                        style={[ts.input, { marginTop: 12 }]} multiline maxLength={300}
                        value={notes[a.appeal_id] ?? ''} onChangeText={(v) => setNotes((n) => ({ ...n, [a.appeal_id]: v }))}
                        placeholder="Note to the vendor (needed to reject)"
                    />
                    <View style={ts.row}>
                        <TouchableOpacity style={[ts.btn, { flex: 1, backgroundColor: T.green }]} disabled={busy} onPress={() => decide(a, true)}><Text style={ts.btnText}>Reopen stall</Text></TouchableOpacity>
                        <TouchableOpacity style={[ts.btn, { flex: 1, backgroundColor: T.red }]} disabled={busy} onPress={() => decide(a, false)}><Text style={ts.btnText}>Reject</Text></TouchableOpacity>
                    </View>
                </View>
            ))}
        </View>
    );
}
