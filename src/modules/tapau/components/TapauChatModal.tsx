// Group chat for one tapau run: the buddy and everyone who joined.
import React, { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { supabase } from '../../../lib/supabase';
import { T } from '../styles';
import { ChatTarget, TapauMessage } from '../types';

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
        <Modal visible={!!target} animationType="slide" onRequestClose={onClose}>
            <KeyboardAvoidingView style={s.screen} behavior="padding">
                <View style={s.header}>
                    <TouchableOpacity onPress={onClose} hitSlop={10}><Text style={s.back}>← Back</Text></TouchableOpacity>
                    <Text style={s.title} numberOfLines={1}>{target?.title}</Text>
                    <Text style={s.sub} numberOfLines={1}>📍 Meet at {target?.meeting_point}</Text>
                </View>

                {messages === null ? (
                    <ActivityIndicator style={{ flex: 1 }} color={T.purple} />
                ) : messages.length === 0 ? (
                    <View style={s.empty}>
                        <Text style={s.emptyText}>No messages yet. Say where you are or when you'll arrive.</Text>
                    </View>
                ) : (
                    <FlatList
                        inverted
                        data={messages}
                        keyExtractor={(m) => String(m.id)}
                        contentContainerStyle={{ padding: 16 }}
                        keyboardShouldPersistTaps="handled"
                        renderItem={({ item: m }) => (
                            <View style={[s.bubble, m.mine ? s.mine : s.theirs]}>
                                {!m.mine ? <Text style={s.name}>{m.name}{m.is_buddy ? ' · buddy' : ''}</Text> : null}
                                <Text style={[s.body, m.mine && { color: '#fff' }]}>{m.body}</Text>
                                <Text style={[s.time, m.mine && { color: '#ddd6fe' }]}>{clock(m.at)}</Text>
                            </View>
                        )}
                    />
                )}

                <View>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={s.quickRow}>
                        {(target?.i_am_buddy ? BUDDY_QUICK : STUDENT_QUICK).map((q) => (
                            <TouchableOpacity key={q} style={s.quick} onPress={() => send(q)} disabled={sending}>
                                <Text style={s.quickText}>{q}</Text>
                            </TouchableOpacity>
                        ))}
                    </ScrollView>
                    <View style={s.inputRow}>
                        <TextInput style={s.input} value={text} onChangeText={setText} placeholder="Message" placeholderTextColor={T.muted} maxLength={300} multiline />
                        <TouchableOpacity style={[s.send, (!text.trim() || sending) && { opacity: 0.5 }]} onPress={() => send(text)} disabled={!text.trim() || sending}>
                            <Text style={s.sendText}>Send</Text>
                        </TouchableOpacity>
                    </View>
                    <Text style={s.notice}>Only this run can see the chat. An admin can read it if a handover is disputed.</Text>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

const s = StyleSheet.create({
    screen: { flex: 1, backgroundColor: '#f8fafc' },
    header: { paddingTop: 48, paddingHorizontal: 16, paddingBottom: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: T.border },
    back: { color: T.muted, fontWeight: '700', fontSize: 15, marginBottom: 6 },
    title: { fontSize: 17, fontWeight: '800', color: T.text },
    sub: { fontSize: 13, color: T.purple, fontWeight: '600', marginTop: 2 },
    empty: { flex: 1, justifyContent: 'center', padding: 32 },
    emptyText: { textAlign: 'center', color: T.muted, fontSize: 14 },
    bubble: { maxWidth: '80%', borderRadius: 14, paddingVertical: 8, paddingHorizontal: 12, marginBottom: 8 },
    mine: { alignSelf: 'flex-end', backgroundColor: T.purple },
    theirs: { alignSelf: 'flex-start', backgroundColor: '#fff', borderWidth: 1, borderColor: T.border },
    name: { fontSize: 12, fontWeight: '700', color: T.purple, marginBottom: 2 },
    body: { fontSize: 15, color: T.text },
    time: { fontSize: 11, color: T.muted, marginTop: 2, alignSelf: 'flex-end' },
    quickRow: { paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
    quick: { borderWidth: 1, borderColor: T.purpleBorder, backgroundColor: T.purpleLight, borderRadius: 16, paddingVertical: 8, paddingHorizontal: 12 },
    quickText: { color: T.purple, fontWeight: '600', fontSize: 13 },
    inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12 },
    input: { flex: 1, maxHeight: 100, backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: T.text },
    send: { backgroundColor: T.purple, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16 },
    sendText: { color: '#fff', fontWeight: '700' },
    notice: { fontSize: 11, color: T.muted, textAlign: 'center', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24 },
});
