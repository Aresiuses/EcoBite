// Pass tab: the run I'm carrying, and meals being brought to me.
import React, { useState } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { canReport, rm, waitDays, when } from '../codes';
import { T, ts } from '../styles';
import { HostedMember, JoinedMeal, MyTapau } from '../types';
import { AppealBox } from '../../food-safety';
import ExplainModal, { ExplainTarget } from './ExplainModal';
import TapauCases from './TapauCases';
import HandoverScanModal from './HandoverScanModal';
import TapauCodeModal from './TapauCodeModal';

interface Props {
    tapau: MyTapau;
    onChanged: () => void;    // reload runs
    onDelivered: () => void;  // points changed
    onShowGroupQr: () => void;
    unread: Record<string, number>; // run id -> new chat messages
    onChat: (runId: string) => void;
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function TapauPanel({ tapau, onChanged, onDelivered, onShowGroupQr, unread, onChat }: Props) {
    const { hosting, joined } = tapau;
    const [scanning, setScanning] = useState(false);
    const [explaining, setExplaining] = useState<ExplainTarget | null>(null);
    const [showing, setShowing] = useState<JoinedMeal | null>(null);
    // Close the QR by itself once the meal has been handed over
    const live = showing ? joined.find((j) => j.member_id === showing.member_id) ?? null : null;

    async function call(fn: string, args: Record<string, unknown>, failTitle: string) {
        const { error } = await supabase.rpc(fn, args);
        if (error) Alert.alert(failTitle, error.message);
        onChanged();
    }

    function confirmCancel() {
        if (!hosting) return;
        Alert.alert('Cancel this tapau run?', 'You keep your own meal. Anyone who joined keeps their reservation and must collect it themselves.', [
            { text: 'Keep it', style: 'cancel' },
            { text: 'Cancel run', style: 'destructive', onPress: () => call('cancel_tapau', { p_run_id: hosting.run_id }, 'Could not cancel') },
        ]);
    }

    function confirmMiss(memberId: string, title: string, body: string) {
        Alert.alert(title, body, [
            { text: 'Back', style: 'cancel' },
            { text: 'Report', style: 'destructive', onPress: () => call('report_tapau_miss', { p_member_id: memberId }, 'Could not report') },
        ]);
    }

    const late = (iso: string | null) => !!iso && new Date(iso).getTime() <= Date.now();
    const total = hosting ? hosting.members.reduce((s, m) => s + Number(m.amount_due), 0) : 0;

    function memberStatus(m: HostedMember) {
        if (m.status === 'delivered') return <Text style={{ color: T.green, fontWeight: '700' }}>Delivered ✓</Text>;
        if (m.case_status) return <Text style={ts.danger}>Missed · see above</Text>;
        if (m.reported) return <Text style={ts.danger}>Reported</Text>;
        if (m.accused) {
            return (
                <TouchableOpacity hitSlop={8} onPress={() => confirmMiss(m.member_id, `${m.name} says you didn't deliver`, `If ${m.name} never showed up, report it now and an admin will decide. If you don't answer, you may not be able to reserve food for 3 days.`)}>
                    <Text style={ts.danger}>Says not delivered ›</Text>
                </TouchableOpacity>
            );
        }
        if (m.status === 'collected' && canReport(hosting?.collected_at ?? null)) {
            return (
                <TouchableOpacity hitSlop={8} onPress={() => confirmMiss(m.member_id, `${m.name} didn't show up?`, 'They have 24 hours to give a reason, and you can accept or dispute it. They still owe you for the meal.')}>
                    <Text style={ts.danger}>Didn't show up</Text>
                </TouchableOpacity>
            );
        }
        return <Text style={{ color: T.muted, fontSize: 13 }}>{Number(m.amount_due) > 0 ? `owes ${rm(m.amount_due)}` : 'free'}</Text>;
    }

    const chatButton = (runId: string) => (
        <TouchableOpacity style={ts.chat} onPress={() => onChat(runId)}>
            <Text style={ts.chatText}>💬 Chat{unread[runId] ? ` (${unread[runId]} new)` : ''}</Text>
        </TouchableOpacity>
    );

    const st = tapau.standing;
    const debt = tapau.cases.find((c) => !c.i_am_buddy && c.owes);
    const offence = !!st && st.demerits >= 2;

    return (
        <View>
            {/* Nothing left to show once an offence has been paid back and waited out */}
            {st && (st.suspended || st.no_reserve_until || (offence && debt) || st.demerits === 1) ? (
                <View style={[ts.card, { backgroundColor: '#fef2f2', borderColor: '#fecaca' }]}>
                    <Text style={[ts.kicker, { color: T.red }]}>{offence ? "YOU CAN'T RESERVE FOOD" : 'WARNING'}</Text>
                    <Text style={ts.title}>
                        {st.suspended ? 'Your account is suspended'
                            : offence && debt ? `1. Pay ${debt.other_name} back ${rm(debt.amount)}\n2. Then wait ${waitDays(st.demerits)} days`
                                : st.no_reserve_until ? `You can reserve again on ${when(st.no_reserve_until)}`
                                    : 'One more warning counts as an offence'}
                    </Text>
                    <Text style={ts.body}>
                        {st.last_reason ? `${st.last_reason}. ` : ''}
                        {st.suspended ? 'Send an appeal below and an EcoBite admin will review it.'
                            : offence && debt ? `The ${waitDays(st.demerits)} days start when ${debt.other_name} confirms the money in EcoBite.`
                                : st.demerits >= 4 ? 'One more offence suspends your account.'
                                    : offence ? 'A second offence means 7 days, and a third suspends your account.'
                                        : 'An offence means no food reservations for 3 days.'}
                    </Text>
                </View>
            ) : null}
            {st?.suspended ? <AppealBox kind="student" /> : null}
            <TapauCases cases={tapau.cases} onChanged={onChanged} onExplain={setExplaining} renderChat={chatButton} />
            {hosting ? (
                <View style={ts.card}>
                    <Text style={ts.kicker}>🛍️ YOUR TAPAU RUN</Text>
                    <Text style={ts.title}>
                        {hosting.status === 'open'
                            ? `${hosting.members.length} of ${hosting.slots} places taken`
                            : `Hand over at ${hosting.meeting_point}`}
                    </Text>
                    <Text style={ts.body}>
                        {hosting.status === 'open'
                            ? `Collect ${hosting.item_name} at ${hosting.stall_name} before ${clock(hosting.collect_by)}.${total > 0 ? ` Bring ${rm(total)} extra to pay for the others.` : ''}`
                            : late(hosting.handover_by)
                                ? 'The safe handover time has passed. Please don’t hand over food that is left.'
                                : `Hand over before ${clock(hosting.handover_by!)} to keep the food safe.`}
                    </Text>
                    {hosting.members.length > 0 ? (
                        <View style={{ marginTop: 10 }}>
                            {hosting.members.map((m) => (
                                <View key={m.member_id} style={ts.member}>
                                    <Text style={ts.memberName}>{m.name}</Text>
                                    {memberStatus(m)}
                                </View>
                            ))}
                        </View>
                    ) : <Text style={ts.small}>Your neighbours can see this on their Feed now.</Text>}

                    {hosting.members.length > 0 ? chatButton(hosting.run_id) : null}
                    {hosting.status === 'open' ? (
                        <>
                            <TouchableOpacity style={ts.btn} onPress={onShowGroupQr}><Text style={ts.btnText}>Show group QR to the vendor</Text></TouchableOpacity>
                            <TouchableOpacity style={ts.ghost} onPress={confirmCancel}><Text style={ts.ghostText}>Cancel run</Text></TouchableOpacity>
                        </>
                    ) : !late(hosting.handover_by) ? (
                        <TouchableOpacity style={ts.btn} onPress={() => setScanning(true)}><Text style={ts.btnText}>Scan handover QR</Text></TouchableOpacity>
                    ) : null}
                </View>
            ) : null}

            {joined.map((j) => (
                <View key={j.member_id} style={ts.card}>
                    <Text style={ts.kicker}>🛍️ {j.status === 'joined' ? 'BEING COLLECTED FOR YOU' : 'READY FOR YOU'}</Text>
                    <Text style={ts.title}>{j.host_name} {j.status === 'joined' ? 'is bringing' : 'has'} your {j.item_name}</Text>
                    <Text style={ts.body}>
                        Meet at {j.meeting_point}
                        {j.status === 'collected' && j.handover_by ? ` before ${clock(j.handover_by)}` : ''}
                        {Number(j.amount_due) > 0 ? ` · pay back ${rm(j.amount_due)}` : ' · nothing to pay'}
                    </Text>
                    {j.status === 'collected' && late(j.handover_by) ? (
                        <Text style={ts.small}>The safe handover time has passed. Please don’t eat this meal.</Text>
                    ) : (
                        <TouchableOpacity style={ts.btn} onPress={() => setShowing(j)}><Text style={ts.btnText}>Show handover QR</Text></TouchableOpacity>
                    )}
                    {chatButton(j.run_id)}
                    {j.reported ? <Text style={[ts.danger, { marginTop: 8 }]}>Reported as not received</Text>
                        : j.status === 'collected' && !j.case_status && canReport(j.collected_at) ? (
                            <TouchableOpacity style={ts.ghost} onPress={() => confirmMiss(j.member_id, "Didn't get your meal?", `${j.host_name} can answer your report. If they don't, they can't reserve food for 3 days or more.`)}>
                                <Text style={ts.danger}>I didn't get my meal</Text>
                            </TouchableOpacity>
                        ) : null}
                    {j.status === 'collected' && !j.case_status && !j.reported ? (
                        <TouchableOpacity style={ts.ghost} onPress={() => setExplaining({ member_id: j.member_id, other_name: j.host_name, item_name: j.item_name })}>
                            <Text style={ts.ghostText}>I can't come</Text>
                        </TouchableOpacity>
                    ) : null}
                </View>
            ))}

            <ExplainModal target={explaining} onClose={() => setExplaining(null)} onSent={onChanged} />
            <HandoverScanModal visible={scanning} onClose={() => setScanning(false)} onDelivered={() => { onChanged(); onDelivered(); }} />
            <TapauCodeModal
                code={live?.code ?? null}
                kicker="HANDOVER QR"
                title={live ? `Show this to ${live.host_name}` : ''}
                hint={live && Number(live.amount_due) > 0 ? `Pay back ${rm(live.amount_due)}, then let your buddy scan this.` : 'Let your buddy scan this to get your meal.'}
                onClose={() => setShowing(null)}
            />
        </View>
    );
}
