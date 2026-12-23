// UC-SU02: Personal Impact Dashboard
// Total CO2e prevented, food rescued, money saved, points balance and real-life equivalents.
import React, { useCallback, useEffect, useState } from 'react';
import {
    View, Text, ScrollView, StyleSheet, TouchableOpacity, RefreshControl, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { COLORS, EQUIVALENTS, TYPICAL_MEAL_PRICE_RM } from '../constants';
import { SustainabilitySummary, SustainabilityView } from '../types';

interface Props {
    refreshKey: number;
    onNavigate: (view: SustainabilityView) => void;
}

function num(v: unknown): number {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
}

function fmt(n: number, digits = 1): string {
    return n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export default function PersonalImpactDashboard({ refreshKey, onNavigate }: Props) {
    const [summary, setSummary] = useState<SustainabilitySummary | null>(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [errorText, setErrorText] = useState<string | null>(null);
    const [carried, setCarried] = useState({ meals: 0, bonus: 0, lost: 0 }); // v1.3: Tapau Buddy

    const load = useCallback(async () => {
        const { data, error } = await supabase.from('sustainability_summary').select('*').maybeSingle();
        if (error) {
            console.warn('[sustainability] load summary failed:', error.message);
            setErrorText(error.message);
        } else {
            setErrorText(null);
            setSummary((data as SustainabilitySummary) ?? null);
        }
        const studentId = (data as SustainabilitySummary | null)?.student_id;
        if (studentId) {
            const [{ data: rows, error: tErr }, { data: pens }] = await Promise.all([
                supabase.from('tapau_members').select('bonus_points').eq('host_id', studentId).eq('status', 'delivered'),
                supabase.from('tapau_penalties').select('points_lost').eq('student_id', studentId),
            ]);
            if (tErr) console.warn('[sustainability] load meals carried failed:', tErr.message);
            else setCarried({ meals: rows.length, bonus: rows.reduce((s, r) => s + num(r.bonus_points), 0), lost: (pens ?? []).reduce((s, r) => s + num(r.points_lost), 0) });
        }
        setLoading(false);
        setRefreshing(false);
    }, []);

    useEffect(() => {
        load();
    }, [load, refreshKey]);

    if (loading) {
        return (
            <View style={styles.center}>
                <ActivityIndicator color={COLORS.green} />
            </View>
        );
    }

    const co2 = num(summary?.co2_saved_kg);
    const meals = num(summary?.meals_rescued);
    const foodKg = num(summary?.food_rescued_kg);
    const paid = num(summary?.amount_paid_rm);
    const moneySaved = Math.max(0, meals * TYPICAL_MEAL_PRICE_RM - paid);
    const balance = num(summary?.points_balance);
    const earned = num(summary?.points_earned) + carried.bonus;
    const spent = num(summary?.points_spent) + carried.lost;
    const byoc = num(summary?.byoc_count);

    return (
        <ScrollView
            style={styles.container}
            contentContainerStyle={styles.content}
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
        >
            {errorText && (
                <View style={styles.errorBox}>
                    <Ionicons name="alert-circle-outline" size={18} color={COLORS.red} />
                    <Text style={styles.errorText}>
                        Could not load your impact: {errorText}
                        {'\n'}Has supabase/migrations/sustainability_module.sql been run?
                    </Text>
                </View>
            )}

            {/* Hero: CO2 prevented */}
            <View style={styles.hero}>
                <View style={styles.heroIcon}>
                    <Ionicons name="leaf" size={22} color="#fff" />
                </View>
                <Text style={styles.heroLabel}>CO₂e you've prevented</Text>
                <Text style={styles.heroValue}>
                    {fmt(co2, 2)} <Text style={styles.heroUnit}>kg</Text>
                </Text>
                <Text style={styles.heroSub}>
                    {meals === 0
                        ? 'Claim your first surplus meal to start your impact.'
                        : `From ${meals} rescued meal${meals === 1 ? '' : 's'}${summary?.desasiswa ? ` · Desasiswa ${summary.desasiswa}` : ''}`}
                </Text>
            </View>

            {/* Stat grid */}
            <View style={styles.grid}>
                <StatCard icon="fast-food-outline" label="Meals rescued" value={String(meals)} />
                <StatCard icon="scale-outline" label="Food rescued" value={`${fmt(foodKg, 2)} kg`} />
                <StatCard icon="wallet-outline" label="Money saved (est.)" value={`RM ${fmt(moneySaved, 2)}`} />
                <StatCard icon="refresh-circle-outline" label="BYOC claims" value={String(byoc)} />
                <StatCard icon="people-outline" label="Meals carried for others" value={String(carried.meals)} />
            </View>

            {/* Points */}
            <View style={styles.card}>
                <View style={styles.rowBetween}>
                    <View>
                        <Text style={styles.cardLabel}>Eco-points balance</Text>
                        <Text style={styles.points}>{balance} pts</Text>
                    </View>
                    <TouchableOpacity style={styles.primaryBtn} onPress={() => onNavigate('store')}>
                        <Ionicons name="gift-outline" size={16} color="#fff" />
                        <Text style={styles.primaryBtnText}>Redeem</Text>
                    </TouchableOpacity>
                </View>
                <View style={styles.pointsSplit}>
                    <Text style={styles.muted}>Earned {earned} pts</Text>
                    <Text style={styles.muted}>·</Text>
                    <Text style={styles.muted}>Spent {spent} pts</Text>
                </View>
            </View>

            {/* Real-life equivalents */}
            <Text style={styles.sectionTitle}>That's about the same as…</Text>
            <View style={styles.card}>
                <Equivalent
                    icon="car-outline"
                    value={fmt(co2 * EQUIVALENTS.carKmPerKg, 1)}
                    text="km not driven in a petrol car"
                />
                <View style={styles.divider} />
                <Equivalent
                    icon="phone-portrait-outline"
                    value={Math.round(co2 * EQUIVALENTS.phoneChargesPerKg).toLocaleString()}
                    text="smartphone full charges"
                />
                <View style={styles.divider} />
                <Equivalent
                    icon="leaf-outline"
                    value={Math.round(co2 * EQUIVALENTS.treeDaysPerKg).toLocaleString()}
                    text="days of CO₂ absorbed by one tree"
                />
            </View>

            {/* Shortcuts */}
            <View style={styles.shortcutRow}>
                <Shortcut icon="receipt-outline" label="Points history" onPress={() => onNavigate('history')} />
                <Shortcut icon="trophy-outline" label="Desasiswa ranks" onPress={() => onNavigate('ranks')} />
            </View>

            <Text style={styles.footnote}>
                CO₂e = portions × weight per portion × emission factor, calculated when the vendor scans your QR.
                Money saved assumes a typical meal price of RM {TYPICAL_MEAL_PRICE_RM.toFixed(2)}.
            </Text>
        </ScrollView>
    );
}

function StatCard({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
    return (
        <View style={styles.statCard}>
            <Ionicons name={icon} size={18} color={COLORS.green} />
            <Text style={styles.statValue}>{value}</Text>
            <Text style={styles.statLabel}>{label}</Text>
        </View>
    );
}

function Equivalent({ icon, value, text }: { icon: keyof typeof Ionicons.glyphMap; value: string; text: string }) {
    return (
        <View style={styles.eqRow}>
            <View style={styles.eqIcon}>
                <Ionicons name={icon} size={18} color={COLORS.greenDark} />
            </View>
            <Text style={styles.eqText}>
                <Text style={styles.eqValue}>{value} </Text>
                {text}
            </Text>
        </View>
    );
}

function Shortcut({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
    return (
        <TouchableOpacity style={styles.shortcut} onPress={onPress} activeOpacity={0.8}>
            <Ionicons name={icon} size={18} color={COLORS.green} />
            <Text style={styles.shortcutText}>{label}</Text>
            <Ionicons name="chevron-forward" size={16} color={COLORS.muted} />
        </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bg },
    content: { padding: 16, paddingBottom: 32, gap: 14 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.bg },
    errorBox: {
        flexDirection: 'row', gap: 8, padding: 12, borderRadius: 12,
        backgroundColor: COLORS.redLight, borderWidth: 1, borderColor: '#fecaca',
    },
    errorText: { flex: 1, color: COLORS.red, fontSize: 12 },
    hero: {
        backgroundColor: COLORS.green, borderRadius: 18, padding: 20, alignItems: 'flex-start',
    },
    heroIcon: {
        width: 38, height: 38, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.2)',
        alignItems: 'center', justifyContent: 'center', marginBottom: 10,
    },
    heroLabel: { color: '#dcfce7', fontSize: 13, fontWeight: '600' },
    heroValue: { color: '#fff', fontSize: 38, fontWeight: '800', marginTop: 2 },
    heroUnit: { fontSize: 18, fontWeight: '700' },
    heroSub: { color: '#dcfce7', fontSize: 12, marginTop: 4 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    statCard: {
        flexBasis: '47%', flexGrow: 1, backgroundColor: COLORS.card, borderRadius: 14,
        borderWidth: 1, borderColor: COLORS.border, padding: 14, gap: 4,
    },
    statValue: { fontSize: 18, fontWeight: '800', color: COLORS.text },
    statLabel: { fontSize: 12, color: COLORS.muted },
    card: {
        backgroundColor: COLORS.card, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14,
    },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    cardLabel: { fontSize: 12, color: COLORS.muted, fontWeight: '600' },
    points: { fontSize: 24, fontWeight: '800', color: COLORS.greenDark, marginTop: 2 },
    pointsSplit: { flexDirection: 'row', gap: 6, marginTop: 8 },
    muted: { fontSize: 12, color: COLORS.muted },
    primaryBtn: {
        flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.green,
        paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10,
    },
    primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
    sectionTitle: { fontSize: 14, fontWeight: '800', color: COLORS.text, marginTop: 4 },
    eqRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
    eqIcon: {
        width: 34, height: 34, borderRadius: 10, backgroundColor: COLORS.greenLight,
        alignItems: 'center', justifyContent: 'center',
    },
    eqText: { flex: 1, fontSize: 13, color: COLORS.text },
    eqValue: { fontWeight: '800', fontSize: 15 },
    divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 4 },
    shortcutRow: { flexDirection: 'row', gap: 10 },
    shortcut: {
        flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.card,
        borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, paddingVertical: 12, paddingHorizontal: 12,
    },
    shortcutText: { flex: 1, fontSize: 13, fontWeight: '700', color: COLORS.text },
    footnote: { fontSize: 11, color: COLORS.muted, lineHeight: 16 },
});
