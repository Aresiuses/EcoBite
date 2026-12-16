// Entry point for the Student module. App.tsx renders this when profiles.role === 'student'
// and owns the shared bottom tab bar; this component only renders the active screen.
import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import SurplusFeedScreen from './screens/SurplusFeedScreen';
import MyClaimsScreen from './screens/MyClaimsScreen';
import PreferencesScreen from './screens/PreferencesScreen';
import { useStudentProfile } from './hooks/useStudentProfile';
import { COLORS } from './constants';

type StudentTab = 'feed' | 'passes' | 'profile';

const TABS: { key: StudentTab; label: string }[] = [
    { key: 'feed', label: '🍱 Surplus' },
    { key: 'passes', label: '🎫 My Passes' },
    { key: 'profile', label: '⚙️ Preferences' },
];

export default function StudentNavigator() {
    const [tab, setTab] = useState<StudentTab>('feed');
    const [passesRefreshKey, setPassesRefreshKey] = useState(0);
    const { profile, loading, reload, save } = useStudentProfile();

    const onReserved = useCallback(() => setPassesRefreshKey((k) => k + 1), []);

    return (
        <View style={{ flex: 1 }}>
            <View style={{ flex: 1 }}>
                {tab === 'feed' && <SurplusFeedScreen profile={profile} onReserved={onReserved} />}
                {tab === 'passes' && (
                    <MyClaimsScreen profile={profile} refreshKey={passesRefreshKey} onProfileChanged={reload} />
                )}
                {tab === 'profile' && <PreferencesScreen profile={profile} loading={loading} save={save} />}
            </View>

            <View style={styles.bottomNav}>
                {TABS.map((t) => (
                    <TouchableOpacity key={t.key} style={styles.navItem} onPress={() => setTab(t.key)}>
                        <Text style={[styles.navText, tab === t.key && styles.navTextActive]}>{t.label}</Text>
                    </TouchableOpacity>
                ))}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    bottomNav: {
        flexDirection: 'row',
        backgroundColor: '#fff',
        borderTopWidth: 1,
        borderTopColor: COLORS.border,
        paddingVertical: 12,
    },
    navItem: { flex: 1, alignItems: 'center' },
    navText: { fontSize: 13, fontWeight: '600', color: COLORS.muted },
    navTextActive: { color: COLORS.green, fontWeight: '800' },
});
