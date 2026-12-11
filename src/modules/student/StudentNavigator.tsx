// Entry point for the Student module. App.tsx renders this when profiles.role === 'student'
// and owns the shared bottom tab bar; this component only renders the active screen.
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import SurplusFeedScreen from './screens/SurplusFeedScreen';
import MyClaimsScreen from './screens/MyClaimsScreen';
import PreferencesScreen from './screens/PreferencesScreen';
import { useStudentProfile } from './hooks/useStudentProfile';
import SustainabilityNavigator from '../sustainability/SustainabilityNavigator';

export type StudentTab = 'feed' | 'passes' | 'impact' | 'profile';

export default function StudentNavigator({ tab }: { tab: StudentTab }) {
    const [passesRefreshKey, setPassesRefreshKey] = useState(0);
    const { profile, loading, reload, save } = useStudentProfile();

    const onReserved = useCallback(() => setPassesRefreshKey((k) => k + 1), []);

    return (
        <View style={{ flex: 1 }}>
            {tab === 'feed' && <SurplusFeedScreen profile={profile} onReserved={onReserved} />}
            {tab === 'passes' && (
                <MyClaimsScreen profile={profile} refreshKey={passesRefreshKey} onProfileChanged={reload} />
            )}
            {tab === 'impact' && (
                <SustainabilityNavigator
                    studentId={profile?.id ?? null}
                    ecoPoints={Number(profile?.eco_points ?? 0)}
                    desasiswa={profile?.desasiswa ?? null}
                    onProfileChanged={reload}
                />
            )}
            {tab === 'profile' && <PreferencesScreen profile={profile} loading={loading} save={save} />}
        </View>
    );
}
