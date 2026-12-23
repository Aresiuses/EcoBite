// v1.2: student "Plan" tab. Segments: Plan (subscription + refunds) · Pay Forward · Legal.
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import PlanScreen from './screens/PlanScreen';
import PayForwardScreen from './screens/PayForwardScreen';
import LegalScreen from './screens/LegalScreen';
import { MembershipView } from './types';
import { COLORS } from './utils';

const VIEWS: { key: MembershipView; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { key: 'plan', label: 'Plan', icon: 'card-outline' },
    { key: 'payforward', label: 'Pay Forward', icon: 'heart-outline' },
    { key: 'legal', label: 'Legal', icon: 'document-text-outline' },
];

interface Props {
    initialView?: MembershipView;
    refreshKey?: number;
    onMembershipChanged: () => void;
}

export default function MembershipNavigator({ initialView = 'plan', refreshKey = 0, onMembershipChanged }: Props) {
    const [view, setView] = useState<MembershipView>(initialView);
    return (
        <View style={styles.container}>
            <View style={styles.segment}>
                {VIEWS.map((v) => {
                    const active = view === v.key;
                    return (
                        <TouchableOpacity
                            key={v.key}
                            style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                            onPress={() => setView(v.key)}
                            activeOpacity={0.8}
                        >
                            <Ionicons name={v.icon} size={15} color={active ? COLORS.greenDark : COLORS.muted} />
                            <Text numberOfLines={1} style={[styles.segmentText, active && styles.segmentTextActive]}>{v.label}</Text>
                        </TouchableOpacity>
                    );
                })}
            </View>
            <View style={{ flex: 1 }}>
                {view === 'plan' && <PlanScreen refreshKey={refreshKey} onChanged={onMembershipChanged} />}
                {view === 'payforward' && <PayForwardScreen refreshKey={refreshKey} />}
                {view === 'legal' && <LegalScreen />}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bg },
    segment: {
        flexDirection: 'row', marginHorizontal: 16, marginTop: 12, padding: 3, borderRadius: 12,
        backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border,
    },
    segmentBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 8, borderRadius: 9 },
    segmentBtnActive: { backgroundColor: COLORS.greenLight },
    segmentText: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
    segmentTextActive: { color: COLORS.greenDark, fontWeight: '800' },
});
