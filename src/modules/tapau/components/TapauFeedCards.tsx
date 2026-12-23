// Feed: "Arun is collecting from this stall, 3 places left". Only runs in the student's own desasiswa are returned.
import React, { useState } from 'react';
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native';
import { AllergenWarningModal } from '../../food-safety';
import { joinRun } from '../joinRun';
import { SCAN_RULE, rm, when } from '../codes';
import { ts } from '../styles';
import { TapauCase, TapauRun } from '../types';

interface Props {
    runs: TapauRun[];
    studentId: string | null;
    canReserve: boolean | null;
    onOpenPlan?: () => void;
    onJoined: () => void;
    waiting?: TapauCase | null; // a no-show report I haven't answered
    debt?: TapauCase | null; // a meal I still have to pay back
    onOpenPasses?: () => void;
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function TapauFeedCards({ runs, studentId, canReserve, onOpenPlan, onJoined, waiting, debt, onOpenPasses }: Props) {
    const [joining, setJoining] = useState<string | null>(null);
    const [warning, setWarning] = useState<{ mode: 'allergen' | 'dietary'; items: string[]; run: TapauRun } | null>(null);

    function ask(run: TapauRun) {
        if (canReserve === false) {
            Alert.alert('Subscribe to reserve', 'Joining a tapau run reserves a meal, which needs an EcoBite subscription.', [
                { text: 'Not now', style: 'cancel' },
                ...(onOpenPlan ? [{ text: 'See plans', onPress: onOpenPlan }] : []),
            ]);
            return;
        }
        const price = Number(run.price);
        Alert.alert(
            `Ask ${run.host_name} to tapau?`,
            `${run.item_name} from ${run.stall_name}\n${price > 0 ? `Pay ${run.host_name} back ${rm(price)} when you meet.` : 'This meal is free.'}\n\nMeet at: ${run.meeting_point}\n\n${SCAN_RULE}`,
            [{ text: 'Cancel', style: 'cancel' }, { text: 'Join', onPress: () => join(run, false) }]
        );
    }

    async function join(run: TapauRun, acknowledgeDietary: boolean) {
        if (!studentId) return;
        setJoining(run.run_id);
        const res = await joinRun(run, studentId, acknowledgeDietary);
        setJoining(null);
        if (!res.ok) {
            if (res.reason === 'error') {
                Alert.alert('Could not join', res.message);
                onJoined(); // refresh: the run may have filled up or closed
            } else {
                setWarning({ mode: res.reason, items: res.items, run });
            }
            return;
        }
        onJoined();
        Alert.alert("You're in! 🛍️", `${run.host_name} will bring your meal. We'll tell you when it has been collected. Your handover QR is in the Pass tab.`);
    }

    const open = runs.filter((r) => new Date(r.collect_by).getTime() > Date.now());
    return (
        <View>
            {waiting ? (
                <TouchableOpacity style={[ts.card, { backgroundColor: '#fef2f2', borderColor: '#fecaca' }]} onPress={onOpenPasses} disabled={!onOpenPasses}>
                    <Text style={[ts.title, { color: '#b91c1c', marginTop: 0 }]}>You missed a handover</Text>
                    <Text style={ts.body}>Give a reason before {when(waiting.due)}, or you can't reserve food for at least 3 days. Tap to answer.</Text>
                </TouchableOpacity>
            ) : null}
            {debt ? (
                <TouchableOpacity style={[ts.card, { backgroundColor: '#fef2f2', borderColor: '#fecaca' }]} onPress={onOpenPasses} disabled={!onOpenPasses}>
                    <Text style={[ts.title, { color: '#b91c1c', marginTop: 0 }]}>Pay {debt.other_name} back {rm(debt.amount)}</Text>
                    <Text style={ts.body}>You can't reserve food until they confirm it. Tap to chat with them.</Text>
                </TouchableOpacity>
            ) : null}
            {open.map((run) => (
                <View key={run.run_id} style={ts.card}>
                    <Text style={ts.kicker}>🛍️ TAPAU BUDDY · YOUR DESASISWA</Text>
                    <Text style={ts.title}>{run.host_name} is collecting {run.item_name}</Text>
                    <Text style={ts.body}>
                        {run.stall_name}{run.campus_hub ? ` · ${run.campus_hub}` : ''} · {Number(run.price) > 0 ? rm(run.price) : 'FREE'}
                    </Text>
                    <Text style={ts.small}>
                        Meet at {run.meeting_point} · {run.slots_left} {run.slots_left === 1 ? 'place' : 'places'} left · join before {clock(run.collect_by)}
                    </Text>
                    <TouchableOpacity style={ts.btn} onPress={() => ask(run)} disabled={joining !== null}>
                        {joining === run.run_id ? <ActivityIndicator color="#fff" /> : <Text style={ts.btnText}>Tapau one for me</Text>}
                    </TouchableOpacity>
                </View>
            ))}
            <AllergenWarningModal
                visible={!!warning}
                mode={warning?.mode ?? 'allergen'}
                items={warning?.items ?? []}
                onClose={() => setWarning(null)}
                onConfirm={warning?.mode === 'dietary' ? () => {
                    const { run } = warning;
                    setWarning(null);
                    join(run, true);
                } : undefined}
            />
        </View>
    );
}
