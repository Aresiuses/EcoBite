// Admin > Appeals: stalls asking to reopen, with their points and recent food reports.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { when } from '../../tapau/codes';
import { Button, C, CaseCard, Fact, Field, LoadFailed, LoadingCards, Notice, NothingHere, Quote, S, Section, Tag, TagRow, t } from '../../../ui';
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

const STATUS: Record<string, string> = { open: 'Not reviewed yet', upheld: 'Upheld', dismissed: 'Dismissed' };

interface Props { onDecided: () => void; onOpenReports: () => void }

export default function AdminVendorAppeals({ onDecided, onOpenReports }: Props) {
    const [rows, setRows] = useState<Appeal[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [failed, setFailed] = useState<string | null>(null);
    const [notes, setNotes] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc('admin_vendor_appeals');
        if (error) console.warn('[food-safety] stall appeals failed:', error.message);
        else setRows((data ?? []) as Appeal[]);
        setFailed(error?.message ?? null);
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

    if (!loaded) return <LoadingCards count={1} />;
    return (
        <Section title="Stall appeals" count={failed ? undefined : rows.length}>
            {failed ? <LoadFailed what="the stall appeals" error={failed} /> : rows.length === 0 ? <NothingHere>No stall appeals are waiting.</NothingHere> : null}
            {rows.map((a) => (
                <CaseCard
                    key={a.appeal_id} title={a.stall_name} tags={<Tag tone="danger" label={a.over_limit ? 'Suspended' : 'On hold'} />}
                    decision={(
                        <>
                            {a.open_reports > 0 ? (
                                <Notice
                                    icon="alert-circle-outline" tone="warning" onPress={onOpenReports}
                                    title={`${a.open_reports} food ${a.open_reports === 1 ? 'report is' : 'reports are'} not reviewed yet.`} text="Open Food reports"
                                />
                            ) : null}
                            <Field
                                label="Note to the vendor (needed to reject)" multiline maxLength={300}
                                value={notes[a.appeal_id] ?? ''} onChangeText={(v) => setNotes((n) => ({ ...n, [a.appeal_id]: v }))}
                            />
                            <Button icon="checkmark" label="Reopen stall" disabled={busy} onPress={() => decide(a, true)} />
                            <Button kind="outlineDanger" icon="close" label="Reject" disabled={busy} onPress={() => decide(a, false)} />
                        </>
                    )}
                >
                    {a.campus_hub ? <Fact label="Cafeteria">{a.campus_hub}</Fact> : null}
                    <Fact label="Email">{a.owner_email}</Fact>
                    <Fact label="Sent">{when(a.sent_at)}</Fact>
                    <Quote from="The vendor's appeal">"{a.message}"</Quote>

                    <Text style={[t.strong, s.head]}>Before you decide</Text>
                    <Fact label="Why it is closed">{a.over_limit ? 'Suspended: demerit limit reached' : 'On hold: several students reported a problem'}</Fact>
                    <Fact label="Demerit points">{a.points} of {a.suspend_at}</Fact>
                    <Fact label="Earlier appeals">{a.earlier_appeals}</Fact>

                    <Text style={[t.strong, s.head]}>Food reports, last 90 days</Text>
                    {a.reports.length === 0 ? <Text style={t.body}>None.</Text> : null}
                    {a.reports.map((r, i) => (
                        <View key={i} style={[s.event, i > 0 && s.line]}>
                            <TagRow style={{ alignItems: 'center' }}>
                                <Text style={t.strong}>{ISSUE_LABEL[r.issue_type] ?? r.issue_type}</Text>
                                <Tag tone={r.status === 'open' ? 'warning' : r.status === 'upheld' ? 'danger' : 'neutral'} label={STATUS[r.status] ?? r.status} />
                                <Text style={[t.small, { color: C.inkSoft }]}>{when(r.at)}</Text>
                            </TagRow>
                            {r.description ? <Text style={t.body}>"{r.description}"</Text> : null}
                        </View>
                    ))}
                </CaseCard>
            ))}
        </Section>
    );
}

const s = StyleSheet.create({
    head: { marginTop: S.lg },
    event: { paddingVertical: S.sm, gap: 2 },
    line: { borderTopWidth: 1, borderTopColor: C.line },
});
