// UC-SU07: Desasiswa Impact Leaderboard
// Ranks residential colleges by CO2e prevented per resident (fair for small and big desasiswa).
// No individual student is ranked or shown.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    View, Text, FlatList, StyleSheet, TouchableOpacity, RefreshControl, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { COLORS } from '../constants';
import { DesasiswaRow } from '../types';

interface Props {
    myDesasiswa: string | null;
    refreshKey: number;
}

type SortKey = 'per_resident' | 'total';

const MEDAL = ['#f59e0b', '#94a3b8', '#b45309'];

export default function DesasiswaLeaderboard({ myDesasiswa, refreshKey }: Props) {
    const [rows, setRows] = useState<DesasiswaRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [sortKey, setSortKey] = useState<SortKey>('per_resident');
    const [errorText, setErrorText] = useState<string | null>(null);

    const load = useCallback(async () => {
        const { data, error } = await supabase.from('desasiswa_leaderboard').select('*');
        if (error) {
            console.warn('[sustainability] load leaderboard failed:', error.message);
            setErrorText(error.message);
        } else {
            setErrorText(null);
            setRows(
                ((data ?? []) as DesasiswaRow[]).map((r) => ({
                    ...r,
                    residents: Number(r.residents),
                    active_students: Number(r.active_students),
                    meals_rescued: Number(r.meals_rescued),
                    co2_saved_kg: Number(r.co2_saved_kg),
                    co2_per_resident_kg: Number(r.co2_per_resident_kg),
                }))
            );
        }
        setLoading(false);
        setRefreshing(false);
    }, []);

    useEffect(() => {
        load();
    }, [load, refreshKey]);

    const ranked = useMemo(() => {
        const key = sortKey === 'per_resident' ? 'co2_per_resident_kg' : 'co2_saved_kg';
        return [...rows].sort((a, b) => b[key] - a[key]);
    }, [rows, sortKey]);

    const campusCo2 = rows.reduce((s, r) => s + r.co2_saved_kg, 0);
    const campusMeals = rows.reduce((s, r) => s + r.meals_rescued, 0);
    const best = ranked.length > 0 ? (sortKey === 'per_resident' ? ranked[0].co2_per_resident_kg : ranked[0].co2_saved_kg) : 0;
    const myRank = myDesasiswa ? ranked.findIndex((r) => r.desasiswa === myDesasiswa) + 1 : 0;

    if (loading) {
        return (
            <View style={styles.center}>
                <ActivityIndicator color={COLORS.green} />
            </View>
        );
    }

    return (
        <FlatList
            style={styles.container}
            data={ranked}
            keyExtractor={(r) => r.desasiswa}
            contentContainerStyle={styles.list}
            refreshControl={
                <RefreshControl
                    refreshing={refreshing}
                    onRefresh={() => {
                        setRefreshing(true);
                        load();
                    }}
                    colors={[COLORS.green]}
                />
            }
            ListHeaderComponent={
                <View style={{ gap: 12, marginBottom: 4 }}>
                    {errorText && <Text style={styles.error}>Could not load leaderboard: {errorText}</Text>}

                    {/* Campus totals */}
                    <View style={styles.campus}>
                        <Ionicons name="earth" size={20} color="#fff" />
                        <View style={{ flex: 1 }}>
                            <Text style={styles.campusLabel}>USM campus impact</Text>
                            <Text style={styles.campusValue}>
                                {campusCo2.toFixed(1)} kg CO₂e · {campusMeals} meals rescued
                            </Text>
                        </View>
                    </View>

                    {myDesasiswa && myRank > 0 && (
                        <Text style={styles.myRank}>
                            Your desasiswa <Text style={{ fontWeight: '800' }}>{myDesasiswa}</Text> is #{myRank} of {ranked.length}
                        </Text>
                    )}

                    <View style={styles.toggle}>
                        <ToggleBtn label="Per resident" active={sortKey === 'per_resident'} onPress={() => setSortKey('per_resident')} />
                        <ToggleBtn label="Total CO₂e" active={sortKey === 'total'} onPress={() => setSortKey('total')} />
                    </View>
                </View>
            }
            ListEmptyComponent={
                <View style={styles.empty}>
                    <Ionicons name="trophy-outline" size={36} color={COLORS.muted} />
                    <Text style={styles.emptyText}>No desasiswa data yet.</Text>
                </View>
            }
            renderItem={({ item, index }) => {
                const value = sortKey === 'per_resident' ? item.co2_per_resident_kg : item.co2_saved_kg;
                const share = best > 0 ? value / best : 0;
                const mine = item.desasiswa === myDesasiswa;
                return (
                    <View style={[styles.row, mine && styles.rowMine]}>
                        <View style={[styles.rank, index < 3 && { backgroundColor: MEDAL[index] }]}>
                            {index < 3 ? (
                                <Ionicons name="trophy" size={14} color="#fff" />
                            ) : (
                                <Text style={styles.rankText}>{index + 1}</Text>
                            )}
                        </View>
                        <View style={{ flex: 1, gap: 4 }}>
                            <View style={styles.rowTop}>
                                <Text style={styles.name} numberOfLines={1}>
                                    {item.desasiswa}
                                    {mine ? '  (you)' : ''}
                                </Text>
                                <Text style={styles.value}>
                                    {sortKey === 'per_resident' ? value.toFixed(3) : value.toFixed(1)} kg
                                </Text>
                            </View>
                            <View style={styles.barTrack}>
                                <View style={[styles.barFill, { width: `${Math.max(2, share * 100)}%` }]} />
                            </View>
                            <Text style={styles.meta}>
                                {item.meals_rescued} meals · {item.active_students}/{item.residents} residents active
                            </Text>
                        </View>
                    </View>
                );
            }}
            ListFooterComponent={
                <Text style={styles.footnote}>
                    "Per resident" divides each desasiswa's CO₂e by its number of registered students, so smaller colleges can
                    compete fairly. Individual students are never ranked.
                </Text>
            }
        />
    );
}

function ToggleBtn({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
    return (
        <TouchableOpacity style={[styles.toggleBtn, active && styles.toggleBtnActive]} onPress={onPress}>
            <Text style={[styles.toggleText, active && styles.toggleTextActive]}>{label}</Text>
        </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bg },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.bg },
    list: { padding: 16, paddingBottom: 32, gap: 10 },
    error: { color: COLORS.red, fontSize: 12 },
    campus: {
        flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: COLORS.green,
        borderRadius: 14, padding: 14,
    },
    campusLabel: { color: '#dcfce7', fontSize: 12, fontWeight: '600' },
    campusValue: { color: '#fff', fontSize: 15, fontWeight: '800', marginTop: 2 },
    myRank: { fontSize: 13, color: COLORS.text },
    toggle: {
        flexDirection: 'row', backgroundColor: COLORS.card, borderRadius: 10, borderWidth: 1,
        borderColor: COLORS.border, padding: 3,
    },
    toggleBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
    toggleBtnActive: { backgroundColor: COLORS.greenLight },
    toggleText: { fontSize: 12, color: COLORS.muted, fontWeight: '600' },
    toggleTextActive: { color: COLORS.greenDark, fontWeight: '800' },
    empty: { alignItems: 'center', gap: 8, paddingTop: 50 },
    emptyText: { color: COLORS.muted, fontSize: 13 },
    row: {
        flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: COLORS.card,
        borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, padding: 12,
    },
    rowMine: { borderColor: COLORS.green, borderWidth: 2 },
    rank: {
        width: 30, height: 30, borderRadius: 15, backgroundColor: COLORS.border,
        alignItems: 'center', justifyContent: 'center',
    },
    rankText: { fontSize: 13, fontWeight: '800', color: COLORS.text },
    rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    name: { flex: 1, fontSize: 14, fontWeight: '700', color: COLORS.text },
    value: { fontSize: 13, fontWeight: '800', color: COLORS.greenDark },
    barTrack: { height: 6, borderRadius: 3, backgroundColor: COLORS.border, overflow: 'hidden' },
    barFill: { height: 6, backgroundColor: COLORS.green, borderRadius: 3 },
    meta: { fontSize: 11, color: COLORS.muted },
    footnote: { fontSize: 11, color: COLORS.muted, lineHeight: 16, marginTop: 8 },
});
