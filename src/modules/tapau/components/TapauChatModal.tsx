// Group chat for one tapau run: the buddy and everyone who joined.
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { ChatTarget, TapauMessage } from '../types';
import { Button, C, Chip, Field, FullSheet, R, S, page, t } from '../../../ui';

interface Props {
    target: ChatTarget | null; // null = closed
    newMessage: number;        // changes whenever a message arrives (useTapau listens for them)
    onClose: () => void;
}

const BUDDY_QUICK = ['At the stall now', 'Collected, heading back', 'Reaching in 5 min', 'Reaching in 10 min', "I'm here"];
const STUDENT_QUICK = ['Where are you now?', 'OK, coming down', "I'm here", 'I will be 5 min late'];

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function TapauChatModal({ target, newMessage, onClose }: Props) {
    const [messages, setMessages] = useState<TapauMessage[] | null>(null); // newest first, for the inverted list
    const [text, setText] = useState('');
    const [sending, setSending] = useState(false);
    const runId = target?.run_id ?? null;

    const load = useCallback(async () => {
        if (!runId) return;
        const { data, error } = await supabase.rpc('list_tapau_messages', { p_run_id: runId });
        if (error) {
            console.warn('[tapau] load chat failed:', error.message);
            setMessages((prev) => prev ?? []);
            return;
        }
        setMessages(((data ?? []) as TapauMessage[]).reverse());
    }, [runId]);

    useEffect(() => {
        setMessages(null);
        setText('');
    }, [runId]);

    useEffect(() => {
        load();
    }, [load, newMessage]);

    async function send(body: string) {
        const clean = body.trim();
        if (!runId || !clean || sending) return;
        setSending(true);
        const { error } = await supabase.rpc('send_tapau_message', { p_run_id: runId, p_body: clean });
        setSending(false);
        if (error) {
            Alert.alert('Not sent', error.message); // the typed text stays, so nothing is lost
            return;
        }
        if (body === text) setText('');
        load();
    }

    return (
        <FullSheet visible={!!target} onClose={onClose} title={target?.title} sub={`Meet at ${target?.meeting_point ?? ''}`}>
            {messages === null ? (
                <ActivityIndicator style={{ flex: 1 }} color={C.action} accessibilityLabel="Loading" />
            ) : messages.length === 0 ? (
                <View style={s.empty}>
                    <Text style={[t.body, { textAlign: 'center' }]}>No messages yet. Say where you are or when you'll arrive.</Text>
                </View>
            ) : (
                <FlatList
                    inverted
                    data={messages}
                    keyExtractor={(m) => String(m.id)}
                    contentContainerStyle={s.list}
                    keyboardShouldPersistTaps="handled"
                    renderItem={({ item: m }) => (
                        <View style={[s.bubble, m.mine ? s.mine : s.theirs]}>
                            {!m.mine ? <Text style={t.smallStrong}>{m.name}{m.is_buddy ? ' (buddy)' : ''}</Text> : null}
                            <Text style={[t.body, m.mine && { color: C.card }]}>{m.body}</Text>
                            <Text style={[t.small, s.time, m.mine && { color: C.card }]}>{clock(m.at)}</Text>
                        </View>
                    )}
                />
            )}

            <View style={s.composer}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={s.quick}>
                    {(target?.i_am_buddy ? BUDDY_QUICK : STUDENT_QUICK).map((q) => (
                        <Chip key={q} label={q} active={false} onPress={() => send(q)} />
                    ))}
                </ScrollView>
                <View style={s.inputRow}>
                    <View style={{ flex: 1 }}>
                        <Field accessibilityLabel="Message" placeholder="Message" value={text} onChangeText={setText} maxLength={300} multiline style={s.input} />
                    </View>
                    <Button label="Send" onPress={() => send(text)} loading={sending} disabled={!text.trim()} />
                </View>
                <Text style={[t.small, s.notice]}>Only this run can see the chat. An admin can read it if a handover is disputed.</Text>
            </View>
        </FullSheet>
    );
}

const s = StyleSheet.create({
    empty: { flex: 1, justifyContent: 'center', padding: S.xxl },
    list: { ...page, paddingHorizontal: S.lg, paddingVertical: S.md },
    bubble: { maxWidth: '84%', borderRadius: R.control, paddingVertical: S.sm, paddingHorizontal: S.md, marginBottom: S.sm },
    mine: { alignSelf: 'flex-end', backgroundColor: C.ink },
    theirs: { alignSelf: 'flex-start', backgroundColor: C.card },
    time: { color: C.inkSoft, alignSelf: 'flex-end' },
    composer: { ...page, borderTopWidth: 1, borderTopColor: C.line, paddingBottom: S.xl },
    quick: { paddingHorizontal: S.lg, paddingVertical: S.md, gap: S.sm },
    inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: S.sm, paddingHorizontal: S.lg },
    input: { minHeight: 45, maxHeight: 100, paddingTop: S.sm + 3 },
    notice: { color: C.inkSoft, textAlign: 'center', paddingHorizontal: S.lg, paddingTop: S.sm },
});
