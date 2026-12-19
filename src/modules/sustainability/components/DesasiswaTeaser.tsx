// v1.1 (supervisor feedback #4): Desasiswa ranking teaser for the student Feed.
// A compact card at the top of the Feed: your desasiswa's rank, the gap to the next place,
// and the current top 3. Tapping it opens the full leaderboard (Impact -> Ranks).
// Uses the same `desasiswa_leaderboard` view and "per resident" ranking as DesasiswaLeaderboard.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { COLORS } from '../constants';
import { DesasiswaRow } from '../types';

interface Props {
    myDesasiswa: string | null;
    refreshKey?: number;          // bump to re-load (e.g. on Feed pull-to-refresh)
    onPress: () => void;          // open the full leaderboard
}

const MEDAL = ['#f59e0b', '#94a3b8', '#b45309'];

export default function DesasiswaTeaser({ myDesasiswa, refreshKey = 0, onPress }: Props) {
    const [rows, setRows] = useState<DesasiswaRow[] | null>(null);

    const load = useCallback(async () => {
        const { data, error } = await supabase.from('desasiswa_leaderboard').select('*');
        if (error) {
            console.warn('[sustainability] teaser load failed:', error.message);
            setRows([]);
            return;
        }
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
    }, []);

    useEffect(() => {
        load();
    }, [load, refreshKey]);

    const ranked = useMemo(
        () => [...(rows ?? [])].sort((a, b) => b.co2_per_resident_kg - a.co2_per_resident_kg),
        [rows]
    );

    // Hide until loaded, and when nobody has rescued anything yet (nothing to compete on).
    if (!rows || ranked.length === 0 || ranked.every((r) => r.co2_saved_kg === 0)) return null;

    const myIndex = myDesasiswa ? ranked.findIndex((r) => r.desasiswa === myDesasiswa) : -1;
    const mine = myIndex >= 0 ? ranked[myIndex] : null;
    const ahead = myIndex > 0 ? ranked[myIndex - 1] : null;

    let headline: string;
    let sub: string;
    if (!mine) {
        headline = `${ranked[0].desasiswa} leads the Desasiswa race`;
        sub = 'Rescue a meal to help your desasiswa climb.';
    } else if (myIndex === 0) {
        const second = ranked[1];
        headline = `${mine.desasiswa} is #1 on campus!`;
        sub = second
            ? `Ahead of ${second.desasiswa} by ${gramsPerResident(mine.co2_per_resident_kg - second.co2_per_resident_kg)} per resident. Keep it up.`
            : 'Keep rescuing to stay on top.';
    } else {
        headline = `${mine.desasiswa} is #${myIndex + 1} of ${ranked.length}`;
        sub = ahead
            ? `${gramsPerResident(ahead.co2_per_resident_kg - mine.co2_per_resident_kg)} CO₂e per resident behind ${ahead.desasiswa}.`
            : '';
    }

    return (
        <TouchableOpacity style={styles.card} activeOpacity={0.85} onPress={onPress}>
            <View style={styles.topRow}>
                <View style={styles.trophy}>
                    <Ionicons name="trophy" size={16} color="#fff" />
                </View>
                <View style={{ flex: 1 }}>
                    <Text style={styles.kicker}>DESASISWA RACE</Text>
                    <Text style={styles.headline} numberOfLines={1}>{headline}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={COLORS.greenDark} />
            </View>

            {!!sub && <Text style={styles.sub} numberOfLines={2}>{sub}</Text>}

            <View style={styles.podium}>
                {ranked.slice(0, 3).map((r, i) => {
                    const isMine = r.desasiswa === myDesasiswa;
                    return (
                        <View key={r.desasiswa} style={[styles.podiumItem, isMine && styles.podiumItemMine]}>
                            <View style={[styles.medal, { backgroundColor: MEDAL[i] }]}>
                                <Text style={styles.medalText}>{i + 1}</Text>
                            </View>
                            <Text style={styles.podiumName} numberOfLines={1}>{r.desasiswa}</Text>
                        </View>
                    );
                })}
            </View>

            <Text style={styles.cta}>See full leaderboard</Text>
        </TouchableOpacity>
    );
}

/** Small per-resident gaps read better in grams. */
function gramsPerResident(kg: number): string {
    const g = Math.max(0, kg) * 1000;
    return g >= 1000 ? `${(g / 1000).toFixed(2)} kg` : `${g < 10 ? g.toFixed(1) : Math.round(g)} g`;
}

const styles = StyleSheet.create({
    card: {
        backgroundColor: COLORS.greenLight,
        borderWidth: 1,
        borderColor: '#86efac',
        borderRadius: 14,
        padding: 12,
        marginBottom: 12,
        gap: 8,
    },
    topRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    trophy: {
        width: 30, height: 30, borderRadius: 15, backgroundColor: COLORS.green,
        alignItems: 'center', justifyContent: 'center',
    },
    kicker: { fontSize: 10, fontWeight: '800', color: COLORS.greenDark, letterSpacing: 0.8 },
    headline: { fontSize: 14, fontWeight: '800', color: COLORS.text, marginTop: 1 },
    sub: { fontSize: 12, color: '#166534' },
    podium: { flexDirection: 'row', gap: 6 },
    podiumItem: {
        flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.card,
        borderRadius: 10, paddingVertical: 6, paddingHorizontal: 8, borderWidth: 1, borderColor: COLORS.border,
    },
    podiumItemMine: { borderColor: COLORS.green, borderWidth: 2 },
    medal: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
    medalText: { color: '#fff', fontSize: 10, fontWeight: '800' },
    podiumName: { flex: 1, fontSize: 11, fontWeight: '700', color: COLORS.text },
    cta: { fontSize: 12, fontWeight: '700', color: COLORS.greenDark, textAlign: 'right' },
});
