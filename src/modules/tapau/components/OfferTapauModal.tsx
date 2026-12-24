import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { MEETING_POINTS, SCAN_RULE } from '../codes';
import { Button, CardLabel, Chip, ChipRow, Field, IconLine, S, Sheet, t } from '../../../ui';

interface Props {
    reservationId: string | null; // the buddy's own pass; null = closed
    onClose: () => void;
    onOffered: () => void;
}

export default function OfferTapauModal({ reservationId, onClose, onOffered }: Props) {
    const [slots, setSlots] = useState(3);
    const [place, setPlace] = useState(MEETING_POINTS[0]);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (reservationId) {
            setSlots(3);
            setPlace(MEETING_POINTS[0]);
        }
    }, [reservationId]);

    async function offer() {
        if (!reservationId) return;
        setSaving(true);
        const { error } = await supabase.rpc('offer_tapau', {
            p_reservation_id: reservationId, p_slots: slots, p_meeting_point: place.trim(),
        });
        setSaving(false);
        if (error) {
            Alert.alert('Could not start the run', error.message);
            return;
        }
        onOffered();
        onClose();
    }

    return (
        <Sheet visible={!!reservationId} onClose={onClose}>
            <CardLabel icon="bag-handle" label="Tapau Buddy" />
            <Text style={t.title} accessibilityRole="header">Bring back meals for your desasiswa</Text>
            <Text style={[t.body, { marginTop: S.xs }]}>
                You pay for the extra meals at the counter. Each student pays you back when you hand theirs over.
                You earn 5 eco-points per meal delivered.
            </Text>

            <Text style={s.label}>How many extra meals?</Text>
            <ChipRow>
                {[1, 2, 3].map((n) => <Chip key={n} label={String(n)} active={slots === n} onPress={() => setSlots(n)} />)}
            </ChipRow>

            <Text style={s.label}>Where will you meet?</Text>
            <ChipRow>
                {MEETING_POINTS.map((p) => <Chip key={p} label={p} active={place === p} onPress={() => setPlace(p)} />)}
            </ChipRow>
            <View style={{ marginVertical: S.md }}>
                <Field accessibilityLabel="Meeting point" value={place} onChangeText={setPlace} maxLength={60} placeholder="e.g. Block B lobby" />
            </View>

            <IconLine icon="alert-circle-outline">{SCAN_RULE}</IconLine>
            <View style={{ gap: S.sm, marginTop: S.lg }}>
                <Button label="Start tapau run" onPress={offer} loading={saving} />
                <Button kind="quiet" label="Not now" onPress={onClose} disabled={saving} />
            </View>
        </Sheet>
    );
}

const s = StyleSheet.create({
    label: { ...StyleSheet.flatten(t.strong), marginTop: S.lg, marginBottom: S.sm },
});
