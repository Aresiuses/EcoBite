// Entry point for the Sustainability module (Module 3).
// StudentNavigator renders this for the "Impact" bottom tab. A segmented bar at the top
// switches between the four screens: Impact · Store · History · Ranks.
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import PersonalImpactDashboard from './screens/PersonalImpactDashboard';
import RewardStore from './screens/RewardStore';
import RedemptionHistory from './screens/RedemptionHistory';
import DesasiswaLeaderboard from './screens/DesasiswaLeaderboard';
import { COLORS } from './constants';
import { SustainabilityView } from './types';

interface Props {
    studentId: string | null;
    ecoPoints: number;
    desasiswa: string | null;
    onProfileChanged: () => void; // re-load profiles row so eco_points updates everywhere
    initialView?: SustainabilityView; // v1.1: lets the Feed teaser open straight on "Ranks"
}

const VIEWS: { key: SustainabilityView; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { key: 'impact', label: 'Impact', icon: 'leaf-outline' },
    { key: 'store', label: 'Store', icon: 'gift-outline' },
    { key: 'history', label: 'History', icon: 'receipt-outline' },
    { key: 'ranks', label: 'Ranks', icon: 'trophy-outline' },
];

export default function SustainabilityNavigator({
    studentId, ecoPoints, desasiswa, onProfileChanged, initialView = 'impact',
}: Props) {
    const [view, setView] = useState<SustainabilityView>(initialView);
    const [refreshKey, setRefreshKey] = useState(0);

    const onRedeemed = useCallback(() => {
        onProfileChanged();
        setRefreshKey((k) => k + 1);
    }, [onProfileChanged]);

    // Re-load the profile (eco_points) every time the Impact tab opens or the student switches screens,
    // so the balance is never stale (e.g. after points were awarded by a vendor scan or by an admin).
    useEffect(() => {
        onProfileChanged();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [view]);

    if (!studentId) {
        return (
            <View style={styles.center}>
                <ActivityIndicator color={COLORS.green} />
            </View>
        );
    }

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
                            <Text numberOfLines={1} style={[styles.segmentText, active && styles.segmentTextActive]}>
                                {v.label}
                            </Text>
                        </TouchableOpacity>
                    );
                })}
            </View>

            <View style={{ flex: 1 }}>
                {view === 'impact' && <PersonalImpactDashboard refreshKey={refreshKey} onNavigate={setView} />}
                {view === 'store' && <RewardStore balance={ecoPoints} onRedeemed={onRedeemed} onRefreshBalance={onProfileChanged} />}
                {view === 'history' && (
                    <RedemptionHistory studentId={studentId} balance={ecoPoints} refreshKey={refreshKey} />
                )}
                {view === 'ranks' && <DesasiswaLeaderboard myDesasiswa={desasiswa} refreshKey={refreshKey} />}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bg },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.bg },
    segment: {
        flexDirection: 'row', marginHorizontal: 16, marginTop: 12, padding: 3, borderRadius: 12,
        backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border,
    },
    segmentBtn: {
        flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
        paddingVertical: 8, borderRadius: 9,
    },
    segmentBtnActive: { backgroundColor: COLORS.greenLight },
    segmentText: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
    segmentTextActive: { color: COLORS.greenDark, fontWeight: '800' },
});