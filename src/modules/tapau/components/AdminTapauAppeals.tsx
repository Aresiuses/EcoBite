// Admin > Reports: suspended students asking for their account back, with everything needed to decide.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { penaltyText, reasonLabel, rm, when } from '../codes';
import { Button, C, CaseCard, Fact, Field, LoadFailed, LoadingCards, NothingHere, Quote, S, Section, Tag, TagRow, t } from '../../../ui';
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
    const [failed, setFailed] = useState<string | null>(null);
    const [notes, setNotes] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc('admin_tapau_appeals');
        if (error) console.warn('[tapau] appeals failed:', error.message);
        else setRows((data ?? []) as Appeal[]);
        setFailed(error?.message ?? null);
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

    if (!loaded) return <LoadingCards count={1} />;
    return (
        <Section title="Student appeals" count={failed ? undefined : rows.length}>
            {failed ? <LoadFailed what="the student appeals" error={failed} /> : rows.length === 0 ? <NothingHere>No student appeals are waiting.</NothingHere> : null}
            {rows.map((a) => (
                <CaseCard
                    key={a.appeal_id} title={a.name} tags={<Tag tone="danger" label="Suspended" />}
                    decision={(
                        <>
                            <Field
                                label="Note to the student (needed to reject)" multiline maxLength={300}
                                value={notes[a.appeal_id] ?? ''} onChangeText={(v) => setNotes((n) => ({ ...n, [a.appeal_id]: v }))}
                            />
                            <Button icon="checkmark" label="Reinstate" disabled={busy} onPress={() => decide(a, true)} />
                            <Button kind="outlineDanger" icon="close" label="Reject" disabled={busy} onPress={() => decide(a, false)} />
                        </>
                    )}
                >
                    {a.desasiswa ? <Fact label="Desasiswa">{a.desasiswa}</Fact> : null}
                    <Fact label="Email">{a.email}</Fact>
                    <Fact label="Sent">{when(a.sent_at)}</Fact>
                    <Quote from="The student's appeal">"{a.message}"</Quote>

                    <Text style={[t.strong, s.head]}>Before you decide</Text>
                    <Fact label="Owes a buddy">{Number(a.owed) > 0 ? rm(a.owed) : 'nothing'}</Fact>
                    <Fact label="Successful handovers">{a.delivered}</Fact>
                    <Fact label="Earlier appeals">{a.earlier_appeals}</Fact>

                    <Text style={[t.strong, s.head]}>Offences and warnings</Text>
                    {a.history.map((h, i) => (
                        <View key={i} style={[s.event, i > 0 && s.line]}>
                            <TagRow style={{ alignItems: 'center' }}>
                                <Tag tone={h.demerits >= 2 ? 'danger' : 'warning'} label={h.demerits >= 2 ? 'Offence' : 'Warning'} />
                                <Text style={[t.small, { color: C.inkSoft }]}>{when(h.at)}</Text>
                            </TagRow>
                            <Text style={t.body}>{penaltyText(h.reason)}{h.item_name ? ` (${h.item_name})` : ''}</Text>
                            {h.student_reason ? <Text style={[t.body, { color: C.inkSoft }]}>Their reason: {reasonLabel(h.student_reason)}{h.student_note ? `. "${h.student_note}"` : ''}</Text> : null}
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
