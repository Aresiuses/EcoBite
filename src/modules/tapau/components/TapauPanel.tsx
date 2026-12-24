// Pass tab: the run I'm carrying, and meals being brought to me.
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { canReport, penaltyText, rm, waitDays, when } from '../codes';
import { Button, C, Card, CardLabel, IconLine, S, Tag, t } from '../../../ui';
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
        if (m.status === 'delivered') return <Tag tone="good" icon="checkmark-circle" label="Delivered" />;
        if (m.case_status) return <Tag tone="danger" label="Missed, see above" />;
        if (m.reported) return <Tag tone="danger" label="Reported" />;
        if (m.accused) {
            return (
                <Button
                    kind="quietDanger" label="Says not delivered"
                    onPress={() => confirmMiss(m.member_id, `${m.name} says you didn't deliver`, `If ${m.name} never showed up, report it now and an admin will decide. If you don't answer, you may not be able to reserve food for 3 days.`)}
                />
            );
        }
        if (m.status === 'collected' && canReport(hosting?.collected_at ?? null)) {
            return (
                <Button
                    kind="quietDanger" label="Didn't show up"
                    onPress={() => confirmMiss(m.member_id, `${m.name} didn't show up?`, 'They have 24 hours to give a reason, and you can accept or dispute it. They still owe you for the meal.')}
                />
            );
        }
        return <Text style={t.body}>{Number(m.amount_due) > 0 ? `owes ${rm(m.amount_due)}` : 'free'}</Text>;
    }

    const chatButton = (runId: string, onTray = false) => (
        <Button
            kind="outline" onTray={onTray} icon="chatbubble-ellipses-outline"
            label={`Chat${unread[runId] ? ` (${unread[runId]} new)` : ''}`} onPress={() => onChat(runId)}
        />
    );

    const st = tapau.standing;
    const debt = tapau.cases.find((c) => !c.i_am_buddy && c.owes);
    const offence = !!st && st.demerits >= 2;

    return (
        <View>
            {/* Nothing left to show once an offence has been paid back and waited out */}
            {st && (st.suspended || st.no_reserve_until || (offence && debt) || st.demerits === 1) ? (
                <Card style={{ backgroundColor: C.ciliTint }}>
                    <CardLabel icon="alert-circle" label={offence ? "You can't reserve food" : 'Warning'} />
                    <Text style={[t.title, { color: C.cili }]}>
                        {st.suspended ? 'Your account is suspended'
                            : offence && debt ? `1. Pay ${debt.other_name} back ${rm(debt.amount)}\n2. Then wait ${waitDays(st.demerits)} days`
                                : st.no_reserve_until ? `You can reserve again on ${when(st.no_reserve_until)}`
                                    : 'One more warning counts as an offence'}
                    </Text>
                    <Text style={[t.body, { marginTop: S.xs }]}>
                        {st.last_reason ? `${penaltyText(st.last_reason)} ` : ''}
                        {st.suspended ? 'Send an appeal below and an EcoBite admin will review it.'
                            : offence && debt ? `The ${waitDays(st.demerits)} days start when ${debt.other_name} confirms the money in EcoBite.`
                                : st.demerits >= 4 ? 'One more offence suspends your account.'
                                    : offence ? 'A second offence means 7 days, and a third suspends your account.'
                                        : 'An offence means no food reservations for 3 days.'}
                    </Text>
                </Card>
            ) : null}
            {st?.suspended ? <AppealBox kind="student" /> : null}
            <TapauCases cases={tapau.cases} onChanged={onChanged} onExplain={setExplaining} renderChat={chatButton} />
            {hosting ? (
                <Card tone="outlined">
                    <CardLabel icon="bag-handle" label="Your tapau run" />
                    <Text style={t.title}>
                        {hosting.status === 'open'
                            ? `${hosting.members.length} of ${hosting.slots} places taken`
                            : `Hand over at ${hosting.meeting_point}`}
                    </Text>
                    <Text style={[t.body, { marginTop: S.xs }]}>
                        {hosting.status === 'open'
                            ? `Collect ${hosting.item_name} at ${hosting.stall_name} before ${clock(hosting.collect_by)}.${total > 0 ? ` Bring ${rm(total)} extra to pay for the others.` : ''}`
                            : late(hosting.handover_by)
                                ? 'The safe handover time has passed. Please don’t hand over food that is left.'
                                : `Hand over before ${clock(hosting.handover_by!)} to keep the food safe.`}
                    </Text>
                    {hosting.members.length > 0 ? (
                        <View style={{ marginTop: S.md }}>
                            {hosting.members.map((m) => (
                                <View key={m.member_id} style={styles.member}>
                                    <Text style={[t.strong, { flex: 1 }]}>{m.name}</Text>
                                    {memberStatus(m)}
                                </View>
                            ))}
                        </View>
                    ) : <Text style={[t.body, { marginTop: S.xs }]}>Your neighbours can see this on their Feed now.</Text>}

                    <View style={styles.actions}>
                        {hosting.status === 'open' ? (
                            <Button icon="qr-code-outline" label="Show group QR to the vendor" onPress={onShowGroupQr} />
                        ) : !late(hosting.handover_by) ? (
                            <Button icon="scan-outline" label="Scan handover QR" onPress={() => setScanning(true)} />
                        ) : null}
                        {hosting.members.length > 0 ? chatButton(hosting.run_id) : null}
                        {hosting.status === 'open' ? <Button kind="quietDanger" label="Cancel run" onPress={confirmCancel} /> : null}
                    </View>
                </Card>
            ) : null}

            {joined.map((j) => (
                <Card key={j.member_id} tone="tray">
                    <CardLabel
                        icon="ticket" label="Your meal"
                        right={<Tag tone="onTray" icon="bag-handle" label={j.status === 'joined' ? 'Being collected for you' : 'Ready for you'} />}
                    />
                    <Text style={t.title}>{j.host_name} {j.status === 'joined' ? 'is bringing' : 'has'} your {j.item_name}</Text>
                    <IconLine icon="people-outline">
                        Meet at {j.meeting_point}
                        {j.status === 'collected' && j.handover_by ? ` before ${clock(j.handover_by)}` : ''}
                    </IconLine>
                    <IconLine icon="cash-outline">{Number(j.amount_due) > 0 ? `Pay back ${rm(j.amount_due)}` : 'Nothing to pay'}</IconLine>
                    {j.status === 'collected' && late(j.handover_by) ? (
                        <Text style={[t.strong, { color: C.ciliOnTray, marginTop: S.sm }]}>The safe handover time has passed. Please don’t eat this meal.</Text>
                    ) : null}
                    {j.reported ? <Text style={[t.strong, { color: C.ciliOnTray, marginTop: S.sm }]}>Reported as not received</Text> : null}
                    <View style={styles.actions}>
                        {j.status === 'collected' && late(j.handover_by) ? null : (
                            <Button icon="qr-code-outline" label="Show handover QR" onPress={() => setShowing(j)} />
                        )}
                        {chatButton(j.run_id, true)}
                        {!j.reported && j.status === 'collected' && !j.case_status && canReport(j.collected_at) ? (
                            <Button
                                kind="quietDanger" onTray label="I didn't get my meal"
                                onPress={() => confirmMiss(j.member_id, "Didn't get your meal?", `${j.host_name} can answer your report. If they don't, they can't reserve food for 3 days or more.`)}
                            />
                        ) : null}
                        {j.status === 'collected' && !j.case_status && !j.reported ? (
                            <Button
                                kind="quiet" onTray label="I can't come"
                                onPress={() => setExplaining({ member_id: j.member_id, other_name: j.host_name, item_name: j.item_name })}
                            />
                        ) : null}
                    </View>
                </Card>
            ))}

            <ExplainModal target={explaining} onClose={() => setExplaining(null)} onSent={onChanged} />
            <HandoverScanModal visible={scanning} onClose={() => setScanning(false)} onDelivered={() => { onChanged(); onDelivered(); }} />
            <TapauCodeModal
                code={live?.code ?? null}
                kicker="Handover QR"
                title={live ? `Show this to ${live.host_name}` : ''}
                hint={live && Number(live.amount_due) > 0 ? `Pay back ${rm(live.amount_due)}, then let your buddy scan this.` : 'Let your buddy scan this to get your meal.'}
                onClose={() => setShowing(null)}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    member: { flexDirection: 'row', alignItems: 'center', gap: S.sm, minHeight: 48, borderTopWidth: 1, borderTopColor: C.line },
    actions: { gap: S.sm, marginTop: S.lg },
});
