import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import Chip from '../../student/components/Chip';
import { MEETING_POINTS, SCAN_RULE } from '../codes';
import { ts } from '../styles';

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
        <Modal visible={!!reservationId} transparent animationType="slide" onRequestClose={onClose}>
            <KeyboardAvoidingView style={ts.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
                <View style={ts.sheet}>
                    <Text style={ts.kicker}>TAPAU BUDDY</Text>
                    <Text style={ts.title}>Bring back meals for your desasiswa</Text>
                    <Text style={ts.body}>
                        You pay for the extra meals at the counter. Each student pays you back when you hand theirs over.
                        You earn 5 eco-points per meal delivered.
                    </Text>

                    <Text style={[ts.memberName, { marginTop: 16, marginBottom: 8 }]}>How many extra meals?</Text>
                    <View style={{ flexDirection: 'row' }}>
                        {[1, 2, 3].map((n) => <Chip key={n} label={String(n)} active={slots === n} onPress={() => setSlots(n)} />)}
                    </View>

                    <Text style={[ts.memberName, { marginTop: 12, marginBottom: 8 }]}>Where will you meet?</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                        {MEETING_POINTS.map((p) => <Chip key={p} label={p} active={place === p} onPress={() => setPlace(p)} />)}
                    </View>
                    <TextInput style={ts.input} value={place} onChangeText={setPlace} maxLength={60} placeholder="e.g. Block B lobby" />

                    <Text style={[ts.small, { marginTop: 12 }]}>{SCAN_RULE}</Text>
                    <TouchableOpacity style={ts.btn} onPress={offer} disabled={saving}>
                        {saving ? <ActivityIndicator color="#fff" /> : <Text style={ts.btnText}>Start tapau run</Text>}
                    </TouchableOpacity>
                    <TouchableOpacity style={ts.ghost} onPress={onClose} disabled={saving}>
                        <Text style={ts.ghostText}>Not now</Text>
                    </TouchableOpacity>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}
