// Entry point for the Sustainability module (Module 3).
// StudentNavigator renders this for the "Impact" bottom tab. A segmented bar at the top
// switches between the four screens: Impact · Store · History · Ranks.
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import PersonalImpactDashboard from './screens/PersonalImpactDashboard';
import RewardStore from './screens/RewardStore';
import RedemptionHistory from './screens/RedemptionHistory';
import DesasiswaLeaderboard from './screens/DesasiswaLeaderboard';
import { C, LoadingCards, S, SegmentsHeader, page } from '../../ui';
import { SustainabilityView } from './types';

interface Props {
    studentId: string | null;
    ecoPoints: number;
    desasiswa: string | null;
    onProfileChanged: () => void; // re-load profiles row so eco_points updates everywhere
    initialView?: SustainabilityView; // v1.1: lets the Feed teaser open straight on "Ranks"
}

const VIEWS: { key: SustainabilityView; label: string }[] = [
    { key: 'impact', label: 'Impact' },
    { key: 'store', label: 'Store' },
    { key: 'history', label: 'History' },
    { key: 'ranks', label: 'Ranks' },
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

    if (!studentId) return <View style={[styles.container, styles.top]}><LoadingCards /></View>;

    return (
        <View style={styles.container}>
            <SegmentsHeader items={VIEWS} value={view} onChange={setView} />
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
    container: { flex: 1, backgroundColor: C.ground },
    top: { ...page, paddingHorizontal: S.lg, paddingTop: S.xs },
});
