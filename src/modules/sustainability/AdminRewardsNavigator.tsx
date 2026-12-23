// Admin "Rewards" tab: Rewards (UC-SU08) · Partner stalls (v1.2 collection points).
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ManageRewardsScreen from './screens/ManageRewardsScreen';
import PartnerStallsScreen from './screens/PartnerStallsScreen';
import { COLORS } from './constants';

type View_ = 'rewards' | 'partners';

const VIEWS: { key: View_; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { key: 'rewards', label: 'Rewards', icon: 'gift-outline' },
    { key: 'partners', label: 'Partner stalls', icon: 'storefront-outline' },
];

export default function AdminRewardsNavigator() {
    const [view, setView] = useState<View_>('rewards');
    return (
        <View style={styles.container}>
            <View style={styles.segment}>
                {VIEWS.map((v) => {
                    const active = view === v.key;
                    return (
                        <TouchableOpacity key={v.key} style={[styles.segBtn, active && styles.segBtnOn]} onPress={() => setView(v.key)}>
                            <Ionicons name={v.icon} size={15} color={active ? COLORS.greenDark : COLORS.muted} />
                            <Text style={[styles.segText, active && styles.segTextOn]}>{v.label}</Text>
                        </TouchableOpacity>
                    );
                })}
            </View>
            <View style={{ flex: 1 }}>
                {view === 'rewards' ? <ManageRewardsScreen /> : <PartnerStallsScreen />}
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
    segBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 8, borderRadius: 9 },
    segBtnOn: { backgroundColor: COLORS.greenLight },
    segText: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
    segTextOn: { color: COLORS.greenDark, fontWeight: '800' },
});
