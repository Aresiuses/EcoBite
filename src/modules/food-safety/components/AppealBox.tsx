// Shown to a suspended student (Pass tab) or a closed stall (Drop tab): ask an admin to reopen it.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { when } from '../../tapau/codes';
import { Button, C, Card, CardLabel, Field, S, t } from '../../../ui';

interface Appeal { message: string; status: 'pending' | 'approved' | 'rejected'; admin_note: string | null; created_at: string; decided_at: string | null }

const RETRY_DAYS = 3; // wording only; the database decides

const KIND = {
    student: {
        table: 'tapau_appeals', rpc: 'submit_tapau_appeal', title: 'Appeal your suspension',
        help: 'Explain what happened and why your account should be reinstated.',
    },
    vendor: {
        table: 'vendor_appeals', rpc: 'submit_vendor_appeal', title: 'Appeal to an admin',
        help: 'Explain what happened, or what you have fixed since.',
    },
} as const;

export default function AppealBox({ kind }: { kind: keyof typeof KIND }) {
    const k = KIND[kind];
    const [latest, setLatest] = useState<Appeal | null>(null);
    const [loaded, setLoaded] = useState(false);
    const [text, setText] = useState('');
    const [sending, setSending] = useState(false);

    const load = useCallback(async () => {
        const { data, error } = await supabase
            .from(k.table).select('message, status, admin_note, created_at, decided_at')
            .order('created_at', { ascending: false }).limit(1).maybeSingle();
        if (error) console.warn('[appeals] load failed:', error.message);
        else setLatest(data as Appeal | null);
        setLoaded(true);
    }, [k]);

    useEffect(() => {
        load();
        const timer = setInterval(load, 30000); // pick up the admin's decision while the tab is open
        return () => clearInterval(timer);
    }, [load]);

    async function send() {
        setSending(true);
        const { error } = await supabase.rpc(k.rpc, { p_message: text.trim() });
        setSending(false);
        if (error) {
            Alert.alert('Appeal not sent', error.message);
            return;
        }
        setText('');
        load();
        Alert.alert('Appeal sent', 'An EcoBite admin will review it. You will see the decision here.');
    }

    if (!loaded) return null;
    if (latest?.status === 'pending') {
        return (
            <Card>
                <CardLabel icon="mail-outline" label={`Appeal sent ${when(latest.created_at)}`} />
                <Text style={t.body}>"{latest.message}"</Text>
                <Text style={[t.strong, { marginTop: S.sm }]}>Waiting for an admin to review it.</Text>
            </Card>
        );
    }

    const retryAt = latest?.status === 'rejected' && latest.decided_at
        ? new Date(new Date(latest.decided_at).getTime() + RETRY_DAYS * 86400000) : null;
    const mustWait = !!retryAt && retryAt.getTime() > Date.now();
    return (
        <Card>
            {latest?.status === 'rejected' ? (
                <View style={{ marginBottom: S.md }}>
                    <Text style={[t.strong, { color: C.cili }]}>Last appeal rejected</Text>
                    <Text style={t.body}>{latest.admin_note}</Text>
                </View>
            ) : null}
            {mustWait ? (
                <Text style={t.strong}>You can appeal again on {when(retryAt!.toISOString())}.</Text>
            ) : (
                <>
                    <Text style={t.title} accessibilityRole="header">{k.title}</Text>
                    <Text style={[t.body, { marginBottom: S.md }]}>{k.help}</Text>
                    <Field label="Your explanation" value={text} onChangeText={setText} multiline maxLength={500} />
                    <Button style={{ marginTop: S.md }} label="Send appeal" onPress={send} loading={sending} disabled={text.trim().length < 10} />
                </>
            )}
        </Card>
    );
}
