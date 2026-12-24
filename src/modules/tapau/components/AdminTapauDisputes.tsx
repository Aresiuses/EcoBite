// Admin > Reports: missed handovers where the buddy and the student disagree.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { reasonLabel, when } from '../codes';
import { Button, C, CaseCard, Fact, LoadFailed, LoadingCards, NothingHere, Quote, R, S, Section, t } from '../../../ui';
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
    const [failed, setFailed] = useState<string | null>(null);
    const [closedChats, setClosedChats] = useState<string[]>([]); // the chat is evidence, so it starts open

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc('admin_tapau_disputes');
        if (error) console.warn('[tapau] disputes failed:', error.message);
        else setRows((data ?? []) as Dispute[]);
        setFailed(error?.message ?? null);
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
                style: decision === 'accept' ? 'default' : 'destructive',
                onPress: async () => {
                    const { error } = await supabase.rpc('admin_decide_tapau_dispute', { p_member_id: d.member_id, p_decision: decision });
                    if (error) Alert.alert('Could not save', error.message);
                    load();
                    onDecided();
                },
            },
        ]);
    }

    if (!loaded) return <LoadingCards count={1} />;
    return (
        <Section title="Tapau Buddy disputes" count={failed ? undefined : rows.length}>
            {failed ? <LoadFailed what="the disputes" error={failed} /> : rows.length === 0 ? <NothingHere>No disputes are waiting.</NothingHere> : null}
            {rows.map((d) => {
                const chatOpen = !closedChats.includes(d.member_id);
                return (
                    <CaseCard
                        key={d.member_id} title={d.item_name}
                        decision={(
                            <>
                                <Text style={t.strong}>Who was at fault?</Text>
                                <Button icon="checkmark" label="Accept the reason" onPress={() => decide(d, 'accept', 'Accept the reason?', 'No penalty, or a warning if the student already missed another handover in the last 30 days.')} />
                                <Text style={[t.small, s.or]}>Or give an offence to one of them:</Text>
                                <Button kind="outlineDanger" icon="alert-circle-outline" label="Student at fault" onPress={() => decide(d, 'reject', 'Reject the reason?', `This counts as an offence. ${d.student} can't reserve food until they pay the buddy back, plus 3 days (7 for a second offence).`)} />
                                <Button kind="outlineDanger" icon="alert-circle-outline" label="Buddy at fault" onPress={() => decide(d, 'buddy', 'Buddy at fault?', `This counts as an offence. ${d.buddy} can't reserve food for 3 days (7 for a second offence). The student owes nothing.`)} />
                            </>
                        )}
                    >
                        <Fact label="Buddy">{d.buddy}</Fact>
                        <Fact label="Student">{d.student}</Fact>
                        <Fact label="Meeting point">{d.meeting_point}</Fact>
                        <Fact label="Collected">{when(d.collected_at)}</Fact>
                        <Fact label="Handover by">{when(d.handover_by)}</Fact>
                        <Quote from="Student says">{d.reason ? reasonLabel(d.reason) : 'no reason'}{d.note ? `. "${d.note}"` : ''}</Quote>
                        {d.chat.length > 0 ? (
                            <>
                                {chatOpen ? (
                                    <ScrollView style={s.chat} contentContainerStyle={{ padding: S.md, gap: S.sm }} nestedScrollEnabled accessibilityLabel="Their chat" tabIndex={0}>
                                        {d.chat.map((c, i) => (
                                            <View key={i}>
                                                <Text style={[t.small, { color: C.inkSoft }]}><Text style={t.smallStrong}>{c.name}</Text>  {when(c.at)}</Text>
                                                <Text style={t.body}>{c.body}</Text>
                                            </View>
                                        ))}
                                    </ScrollView>
                                ) : null}
                                <Button
                                    kind="quiet" icon="chatbubbles-outline" style={{ alignSelf: 'flex-start' }} label={chatOpen ? 'Hide chat' : `Read their chat (${d.chat.length})`}
                                    onPress={() => setClosedChats((ids) => (chatOpen ? [...ids, d.member_id] : ids.filter((id) => id !== d.member_id)))}
                                />
                            </>
                        ) : <Text style={[t.body, { color: C.inkSoft, marginTop: S.md }]}>They didn't use the chat.</Text>}
                    </CaseCard>
                );
            })}
        </Section>
    );
}

const s = StyleSheet.create({
    chat: { maxHeight: 260, borderWidth: 1, borderColor: C.line, borderRadius: R.control, marginTop: S.md },
    or: { color: C.inkSoft, marginTop: S.sm },
});
