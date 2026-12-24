// UC-SU07: Desasiswa Impact Leaderboard
// Ranks residential colleges by CO2e prevented per resident (fair for small and big desasiswa).
// No individual student is ranked or shown.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, FlatList, StyleSheet, RefreshControl } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { DesasiswaRow } from '../types';
import { C, Card, CardLabel, EmptyState, LoadingCards, Notice, PlainBar, R, S, Segments, StatRow, Tag, page, t } from '../../../ui';

interface Props {
    myDesasiswa: string | null;
    refreshKey: number;
}

type SortKey = 'per_resident' | 'total';

const SORTS: { key: SortKey; label: string }[] = [{ key: 'per_resident', label: 'Per resident' }, { key: 'total', label: 'Total CO₂e' }];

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

    if (loading) return <View style={styles.list}><LoadingCards /></View>;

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
                    colors={[C.action]}
                />
            }
            ListHeaderComponent={
                <View style={{ marginBottom: S.md }}>
                    {errorText ? <Notice icon="alert-circle-outline" tone="danger" title={`Could not load leaderboard: ${errorText}`} /> : null}
                    {myDesasiswa && myRank > 0 ? (
                        <Text style={[t.title, { marginBottom: S.md }]}>Your desasiswa {myDesasiswa} is #{myRank} of {ranked.length}</Text>
                    ) : null}
                    <Card style={{ paddingBottom: S.sm }}>
                        <CardLabel icon="earth-outline" label="USM campus impact" />
                        <StatRow label="CO₂e" value={`${campusCo2.toFixed(2)} kg`} />
                        <StatRow label="Meals rescued" value={String(campusMeals)} last />
                    </Card>
                    <Segments items={SORTS} value={sortKey} onChange={setSortKey} />
                </View>
            }
            ListEmptyComponent={<EmptyState title="No desasiswa data yet." />}
            renderItem={({ item, index }) => {
                const value = sortKey === 'per_resident' ? item.co2_per_resident_kg : item.co2_saved_kg;
                const mine = item.desasiswa === myDesasiswa;
                return (
                    <View style={[styles.row, index === 0 && styles.first, index === ranked.length - 1 && styles.last]}>
                        <Text style={[t.button, styles.rank]}>{index + 1}</Text>
                        <View style={{ flex: 1, gap: S.xs }}>
                            <View style={styles.rowTop}>
                                <View style={styles.name}>
                                    <Text style={mine ? t.strong : t.body}>{item.desasiswa}</Text>
                                    {mine ? <Tag label="Yours" tone="good" /> : null}
                                </View>
                                <Text style={t.strong}>{value.toFixed(2)} kg</Text>
                            </View>
                            <PlainBar share={best > 0 ? value / best : 0} />
                            <Text style={[t.small, { color: C.inkSoft }]}>
                                {item.meals_rescued} meals, {item.active_students}/{item.residents} residents active
                            </Text>
                        </View>
                    </View>
                );
            }}
            ListFooterComponent={
                <Text style={[t.small, styles.footnote]}>
                    "Per resident" divides each desasiswa's CO₂e by its number of registered students, so smaller colleges can
                    compete fairly. Individual students are never ranked.
                </Text>
            }
        />
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: C.ground },
    list: { ...page, padding: S.lg, paddingBottom: S.xxl },
    row: {
        flexDirection: 'row', gap: S.sm, backgroundColor: C.card, paddingHorizontal: S.lg, paddingVertical: S.md,
        borderBottomWidth: 1, borderBottomColor: C.line,
    },
    first: { borderTopLeftRadius: R.card, borderTopRightRadius: R.card },
    last: { borderBottomLeftRadius: R.card, borderBottomRightRadius: R.card, borderBottomWidth: 0 },
    rank: { width: 20 },
    rowTop: { flexDirection: 'row', alignItems: 'flex-start', gap: S.sm },
    name: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: S.sm },
    footnote: { color: C.inkSoft, marginTop: S.md },
});
