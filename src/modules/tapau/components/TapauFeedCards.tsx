// Feed: "Arun is collecting from this stall, 3 places left". Only runs in the student's own desasiswa are returned.
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { AllergenWarningModal } from '../../food-safety';
import { formatPrice } from '../../student/utils';
import { joinRun } from '../joinRun';
import { SCAN_RULE, rm, when } from '../codes';
import { Button, Card, CardLabel, IconLine, Notice, S, StallName, t, timeWords } from '../../../ui';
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
    ratingOf?: (listingId: string) => number | null | undefined; // the stall's average
    onBlocked?: () => void; // set while I can't reserve: explains why instead of joining
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function TapauFeedCards({ runs, studentId, canReserve, onOpenPlan, onJoined, waiting, debt, onOpenPasses, ratingOf, onBlocked }: Props) {
    const [joining, setJoining] = useState<string | null>(null);
    const [warning, setWarning] = useState<{ mode: 'allergen' | 'dietary'; items: string[]; run: TapauRun } | null>(null);

    function ask(run: TapauRun) {
        if (onBlocked) {
            onBlocked();
            return;
        }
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
        Alert.alert("You're in!", `${run.host_name} will bring your meal. We'll tell you when it has been collected. Your handover QR is in the Pass tab.`);
    }

    const open = runs.filter((r) => new Date(r.collect_by).getTime() > Date.now());
    return (
        <View>
            {waiting ? (
                <Notice
                    icon="alert-circle-outline" tone="danger" title="You missed a handover" onPress={onOpenPasses}
                    text={`Give a reason before ${when(waiting.due)}, or you can't reserve food for at least 3 days. Tap to answer.`}
                />
            ) : null}
            {debt ? (
                <Notice
                    icon="cash-outline" tone="danger" title={`Pay ${debt.other_name} back ${rm(debt.amount)}`} onPress={onOpenPasses}
                    text="You can't reserve food until they confirm it. Tap to chat with them."
                />
            ) : null}
            {open.map((run) => (
                <Card key={run.run_id} tone="outlined">
                    <CardLabel
                        icon="bag-handle"
                        label={`${run.host_name} is collecting, ${run.slots_left} ${run.slots_left === 1 ? 'spot' : 'spots'} left`}
                    />
                    <View style={styles.top}>
                        <Text style={[t.title, { flex: 1 }]}>{run.item_name}</Text>
                        <Text style={t.price}>{formatPrice(Number(run.price))}</Text>
                    </View>
                    <IconLine icon="storefront-outline"><StallName name={run.stall_name} rating={ratingOf?.(run.listing_id)} />{run.campus_hub ? `, ${run.campus_hub}` : ''}</IconLine>
                    <IconLine icon="people-outline">Meet at {run.meeting_point}, in your desasiswa</IconLine>
                    <IconLine icon="time-outline">
                        {timeWords(new Date(run.collect_by).getTime() - Date.now())}, join before {clock(run.collect_by)}
                    </IconLine>
                    <Button
                        style={{ marginTop: S.lg }} label="Tapau one for me" onPress={() => ask(run)} unavailable={!!onBlocked}
                        loading={joining === run.run_id} disabled={joining !== null}
                    />
                </Card>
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

const styles = StyleSheet.create({
    top: { flexDirection: 'row', alignItems: 'flex-start', gap: S.md, marginBottom: S.xs },
});
