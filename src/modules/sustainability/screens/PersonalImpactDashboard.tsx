// UC-SU02: Personal Impact Dashboard
// Total CO2e prevented, food rescued, money saved, points balance and real-life equivalents.
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { rm } from '../../../lib/money';
import { supabase } from '../../../lib/supabase';
import { EQUIVALENTS, TYPICAL_MEAL_PRICE_RM } from '../constants';
import { SustainabilitySummary, SustainabilityView } from '../types';
import { Button, C, Card, CardLabel, IconName, LoadingCards, Notice, S, StatRow, page, t } from '../../../ui';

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

    if (loading) return <View style={styles.content}><LoadingCards /></View>;

    const co2 = num(summary?.co2_saved_kg);
    const meals = num(summary?.meals_rescued);
    const foodKg = num(summary?.food_rescued_kg);
    const paid = num(summary?.amount_paid_rm);
    const moneySaved = Math.max(0, meals * TYPICAL_MEAL_PRICE_RM - paid);
    const balance = num(summary?.points_balance);
    const earned = num(summary?.points_earned) + carried.bonus;
    const spent = num(summary?.points_spent);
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
                    colors={[C.action]}
                />
            }
        >
            {errorText ? (
                <Notice
                    icon="alert-circle-outline" tone="danger" title={`Could not load your impact: ${errorText}`}
                    text="Has supabase/migrations/sustainability_module.sql been run?"
                />
            ) : null}

            {/* The one big figure, and what it means in real life */}
            <Card>
                <CardLabel icon="leaf-outline" label="CO₂e you've prevented" />
                <Text style={t.display}>{fmt(co2, 2)} kg</Text>
                <Text style={t.body}>
                    {meals === 0
                        ? 'Claim your first surplus meal to start your impact.'
                        : `From ${meals} rescued meal${meals === 1 ? '' : 's'}`}
                </Text>
                {meals > 0 && summary?.desasiswa ? <Text style={[t.body, { color: C.inkSoft }]}>Desasiswa {summary.desasiswa}</Text> : null}

                <Text style={[t.strong, styles.same]}>That's about the same as…</Text>
                <Equivalent
                    icon="car-outline"
                    value={fmt(co2 * EQUIVALENTS.carKmPerKg, 1)}
                    text="km not driven in a petrol car"
                />
                <Equivalent
                    icon="phone-portrait-outline"
                    value={Math.round(co2 * EQUIVALENTS.phoneChargesPerKg).toLocaleString()}
                    text="smartphone full charges"
                />
                <Equivalent
                    icon="leaf-outline"
                    value={Math.round(co2 * EQUIVALENTS.treeDaysPerKg).toLocaleString()}
                    text="days of CO₂ absorbed by one tree"
                />
            </Card>

            <Card>
                <View style={styles.points}>
                    <View style={{ flex: 1 }}>
                        <Text style={t.strong}>Eco-points balance</Text>
                        <Text style={t.price}>{balance} pts</Text>
                    </View>
                    <Button icon="gift-outline" label="Redeem" onPress={() => onNavigate('store')} />
                </View>
                <StatRow label="Earned" value={`${earned} pts`} />
                <StatRow label="Spent" value={`${spent} pts`} />
                <StatRow label="Penalties" value={`${carried.lost} pts`} last />
            </Card>

            <Card style={{ paddingVertical: S.sm }}>
                <StatRow label="Meals rescued" value={String(meals)} />
                <StatRow label="Food rescued" value={`${fmt(foodKg, 2)} kg`} />
                <StatRow label="Money saved (est.)" value={rm(moneySaved)} />
                <StatRow label="BYOC claims" value={String(byoc)} />
                <StatRow label="Meals carried for others" value={String(carried.meals)} last />
            </Card>

            <Notice icon="receipt-outline" title="Points history" onPress={() => onNavigate('history')} />
            <Notice icon="trophy-outline" title="Desasiswa ranks" onPress={() => onNavigate('ranks')} />

            <Text style={[t.small, { color: C.inkSoft }]}>
                CO₂e = portions × weight per portion × emission factor, calculated when the vendor scans your QR.
                Money saved assumes a typical meal price of {rm(TYPICAL_MEAL_PRICE_RM)}.
            </Text>
        </ScrollView>
    );
}

function Equivalent({ icon, value, text }: { icon: IconName; value: string; text: string }) {
    return (
        <View style={styles.equivalent}>
            <Ionicons name={icon} size={20} color={C.inkSoft} />
            <Text style={[t.body, { flex: 1 }]}><Text style={t.strong}>{value}</Text> {text}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: C.ground },
    content: { ...page, padding: S.lg, paddingBottom: S.xxl },
    same: { marginTop: S.lg, marginBottom: S.xs, paddingTop: S.md, borderTopWidth: 1, borderTopColor: C.line },
    equivalent: { flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: 36 },
    points: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: S.md, marginBottom: S.sm },
});
