// Pass tab: missed handovers that still need an answer, a decision or a repayment.
import React, { useState } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { reasonLabel, rm, when } from '../codes';
import { T, ts } from '../styles';
import { TapauCase } from '../types';

interface Props {
    cases: TapauCase[];
    onChanged: () => void;
    onExplain: (c: TapauCase) => void;
    renderChat: (runId: string) => React.ReactNode;
}

export default function TapauCases({ cases, onChanged, onExplain, renderChat }: Props) {
    const [busy, setBusy] = useState(false);

    async function call(fn: string, args: Record<string, unknown>) {
        setBusy(true);
        const { error } = await supabase.rpc(fn, args);
        setBusy(false);
        if (error) Alert.alert('Could not save', error.message);
        onChanged();
    }

    function respond(c: TapauCase, accept: boolean) {
        const admitting = accept && c.reason === 'buddy_absent';
        Alert.alert(
            accept ? (admitting ? 'You were not there?' : 'Accept this reason?') : 'Dispute this reason?',
            admitting ? `You get a warning, and ${c.other_name} owes you nothing. If an admin finds this instead, it counts as an offence.`
                : accept ? `${c.other_name} still pays you back${c.amount > 0 ? ` ${rm(c.amount)}` : ''}.`
                    : 'An EcoBite admin will decide.',
            [{ text: 'Back', style: 'cancel' }, {
                text: accept ? 'Accept' : 'Dispute',
                onPress: () => call('respond_tapau_reason', { p_member_id: c.member_id, p_accept: accept }),
            }]
        );
    }

    function repaid(c: TapauCase) {
        Alert.alert('Money returned?', `Confirm that ${c.other_name} paid you back ${rm(c.amount)}.`, [
            { text: 'Not yet', style: 'cancel' },
            { text: 'Yes, got it', onPress: () => call('confirm_tapau_repaid', { p_member_id: c.member_id }) },
        ]);
    }

    function describe(c: TapauCase): string {
        const why = c.reason ? `"${reasonLabel(c.reason)}"${c.note ? `: ${c.note}` : ''}` : '';
        if (c.i_am_buddy) {
            if (c.status === 'waiting') return `${c.other_name} has until ${when(c.due)} to explain.`;
            if (c.status === 'given') return `${c.other_name} says ${why}. Answer before ${when(c.due)}.`;
            if (c.status === 'disputed') return 'An EcoBite admin is reviewing this.';
            return `${c.other_name} still owes you ${rm(c.amount)}.`;
        }
        if (c.status === 'waiting') return `${c.other_name} says you didn't show up. Give a reason before ${when(c.due)}, or you can't reserve food until you pay them back, plus 3 days.`;
        if (c.status === 'given') return `You said ${why}. Waiting for ${c.other_name} to answer.`;
        if (c.status === 'disputed') return 'An EcoBite admin is reviewing this.';
        return `Pay ${c.other_name} back ${rm(c.amount)}. You can't reserve any food until they confirm it here in EcoBite.`;
    }

    return (
        <View>
            {cases.map((c) => (
                <View key={c.member_id} style={[ts.card, { backgroundColor: '#fffbeb', borderColor: '#fde68a' }]}>
                    <Text style={[ts.kicker, { color: '#b45309' }]}>MISSED HANDOVER · {c.item_name}</Text>
                    <Text style={ts.body}>{describe(c)}</Text>
                    {renderChat(c.run_id)}
                    {!c.i_am_buddy && c.status === 'waiting' ? (
                        <TouchableOpacity style={ts.btn} onPress={() => onExplain(c)}><Text style={ts.btnText}>Give a reason</Text></TouchableOpacity>
                    ) : null}
                    {c.i_am_buddy && c.status === 'given' ? (
                        <View style={ts.row}>
                            <TouchableOpacity style={[ts.btn, { flex: 1 }]} disabled={busy} onPress={() => respond(c, true)}><Text style={ts.btnText}>Accept</Text></TouchableOpacity>
                            <TouchableOpacity style={[ts.btn, { flex: 1, backgroundColor: T.red }]} disabled={busy} onPress={() => respond(c, false)}><Text style={ts.btnText}>Dispute</Text></TouchableOpacity>
                        </View>
                    ) : null}
                    {c.owes ? (
                        c.i_am_buddy ? (
                            <TouchableOpacity style={ts.ghost} disabled={busy} onPress={() => repaid(c)}>
                                <Text style={{ color: T.purple, fontWeight: '700' }}>They paid me back {rm(c.amount)}</Text>
                            </TouchableOpacity>
                        ) : c.status !== 'resolved' ? <Text style={ts.small}>You still owe {c.other_name} {rm(c.amount)}. You can't reserve any food until they confirm it.</Text> : null
                    ) : null}
                </View>
            ))}
        </View>
    );
}
