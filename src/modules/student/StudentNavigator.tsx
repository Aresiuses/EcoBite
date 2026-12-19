import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import SurplusFeedScreen from './screens/SurplusFeedScreen';
import MyClaimsScreen from './screens/MyClaimsScreen';
import PreferencesScreen from './screens/PreferencesScreen';
import { useStudentProfile } from './hooks/useStudentProfile';
// Replace with the actual entry screen in src/modules/sustainability/
import SustainabilityNavigator from '../sustainability/SustainabilityNavigator';
import { SustainabilityView } from '../sustainability/types';
import MembershipNavigator from '../membership/MembershipNavigator';
import { useMembership, usePayForwardStatus } from '../membership/hooks/useMembership';

export type StudentTab = 'feed' | 'passes' | 'impact' | 'plan' | 'profile';

interface Props {
    tab: StudentTab;
    onTabChange?: (tab: StudentTab) => void; // lets a screen switch the bottom tab (e.g. Feed teaser -> Ranks)
}

export default function StudentNavigator({ tab, onTabChange }: Props) {
    const [passesRefreshKey, setPassesRefreshKey] = useState(0);
    const [impactView, setImpactView] = useState<SustainabilityView>('impact');
    const [membershipKey, setMembershipKey] = useState(0);
    const { profile, loading, reload, save } = useStudentProfile();

    // v1.2: subscription gate + Pay Forward Day (re-checked whenever the tab changes)
    const { membership } = useMembership(membershipKey);
    const { status: payForward } = usePayForwardStatus(membershipKey);
    const canReserve = membership ? !membership.require_subscription || membership.active : null;

    const onReserved = useCallback(() => {
        setPassesRefreshKey((k) => k + 1);
        setMembershipKey((k) => k + 1); // pool balance changes on Pay Forward Day
    }, []);

    // v1.1: the Desasiswa teaser on the Feed opens Impact -> Ranks directly.
    const openRanks = useCallback(() => {
        setImpactView('ranks');
        onTabChange?.('impact');
    }, [onTabChange]);

    const openPlan = useCallback(() => onTabChange?.('plan'), [onTabChange]);

    // Opening Impact from the bottom bar should still land on the Impact dashboard.
    useEffect(() => {
        if (tab !== 'impact') setImpactView('impact');
    }, [tab]);

    // Refresh membership/pool whenever the student switches tabs
    useEffect(() => {
        setMembershipKey((k) => k + 1);
    }, [tab]);

    return (
        <View style={{ flex: 1 }}>
            {tab === 'feed' && (
                <SurplusFeedScreen
                    profile={profile}
                    onReserved={onReserved}
                    onOpenRanks={onTabChange ? openRanks : undefined}
                    canReserve={canReserve}
                    onOpenPlan={onTabChange ? openPlan : undefined}
                    payForward={payForward}
                />
            )}
            {tab === 'passes' && (
                <MyClaimsScreen profile={profile} refreshKey={passesRefreshKey} onProfileChanged={reload} />
            )}
            {tab === 'impact' && <SustainabilityNavigator studentId={profile?.id ?? null}
                                                          ecoPoints={Number(profile?.eco_points ?? 0)}
                                                          desasiswa={profile?.desasiswa ?? null}
                                                          onProfileChanged={reload}
                                                          initialView={impactView} />}
            {tab === 'plan' && (
                <MembershipNavigator
                    refreshKey={membershipKey}
                    onMembershipChanged={() => setMembershipKey((k) => k + 1)}
                />
            )}
            {tab === 'profile' && <PreferencesScreen profile={profile} loading={loading} save={save} />}
        </View>
    );
}
