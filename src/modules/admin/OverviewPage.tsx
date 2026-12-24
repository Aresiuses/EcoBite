import React from 'react';
import { rm } from '../../lib/money';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { A } from './theme';
import { AdminPage, Overview } from './types';

interface Props {
    data: Overview | null;
    error: string | null;
    onOpen: (page: AdminPage) => void;
}

export default function OverviewPage({ data, error, onOpen }: Props) {
    if (!data) {
        return error
            ? <Text style={s.error}>Could not load the overview: {error}{'\n'}Has supabase/migrations/admin_panel.sql been run?</Text>
            : <ActivityIndicator style={{ marginTop: 40 }} color={A.green} />;
    }
    const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
    const tasks: { page: AdminPage; count: number; label: string; hint: string }[] = [
        { page: 'reports' as const, count: data.food_reports, label: plural(data.food_reports, 'food report'), hint: 'Uphold or dismiss' },
        { page: 'tapau' as const, count: data.tapau_disputes, label: plural(data.tapau_disputes, 'Tapau Buddy dispute'), hint: 'Decide who was at fault' },
        { page: 'appeals' as const, count: data.appeals, label: plural(data.appeals, 'appeal'), hint: 'From stalls and suspended students' },
        { page: 'finance' as const, count: data.refunds, label: plural(data.refunds, 'refund request'), hint: 'Approve or deny' },
        { page: 'stalls' as const, count: data.stalls_suspended, label: plural(data.stalls_suspended, 'stall suspended or on hold', 'stalls suspended or on hold'), hint: 'Check and reinstate' },
    ].filter((t) => t.count > 0);

    const figures = [
        { label: 'Meals rescued', value: String(data.meals_month) },
        { label: 'CO₂e prevented', value: `${Number(data.co2_month).toFixed(1)} kg` },
        { label: 'Tapau Buddy meals', value: String(data.tapau_month) },
        { label: 'Active subscribers', value: String(data.subscribers) },
        { label: 'Pay Forward pool', value: rm(data.payforward_pool) },
    ];

    return (
        <ScrollView contentContainerStyle={s.content}>
            <Text style={s.section}>Needs your decision</Text>
            {tasks.length === 0 ? (
                <View style={s.done}>
                    <Ionicons name="checkmark-circle" size={22} color={A.green} />
                    <Text style={s.doneText}>Nothing is waiting for you.</Text>
                </View>
            ) : (
                <View style={s.list}>
                    {tasks.map((t, i) => (
                        <TouchableOpacity key={t.page} style={[s.task, i > 0 && s.divider]} onPress={() => onOpen(t.page)} accessibilityRole="button">
                            <View style={{ flex: 1 }}>
                                <Text style={s.taskLabel}>{t.label}</Text>
                                <Text style={s.taskHint}>{t.hint}</Text>
                            </View>
                            <Ionicons name="chevron-forward" size={18} color={A.muted} />
                        </TouchableOpacity>
                    ))}
                </View>
            )}

            <Text style={[s.section, { marginTop: 28 }]}>This month</Text>
            <View style={s.figures}>
                {figures.map((f) => (
                    <View key={f.label} style={s.figure}>
                        <Text style={s.figureValue}>{f.value}</Text>
                        <Text style={s.figureLabel}>{f.label}</Text>
                    </View>
                ))}
            </View>
            <Text style={s.note}>Subscribers and the Pay Forward pool show today's totals.</Text>
        </ScrollView>
    );
}

const s = StyleSheet.create({
    content: { padding: 16, paddingBottom: 40 },
    section: { fontSize: 16, fontWeight: '700', color: A.text, marginBottom: 10 },
    list: { backgroundColor: A.card, borderRadius: 12, borderWidth: 1, borderColor: A.border },
    task: { flexDirection: 'row', alignItems: 'center', padding: 16 },
    divider: { borderTopWidth: 1, borderTopColor: A.border },
    taskLabel: { fontSize: 15, fontWeight: '700', color: A.text },
    taskHint: { fontSize: 13, color: A.muted, marginTop: 2 },
    done: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: A.greenLight, borderRadius: 12, padding: 16 },
    doneText: { fontSize: 15, color: A.green, fontWeight: '600' },
    figures: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    figure: { flexGrow: 1, flexBasis: 150, backgroundColor: A.card, borderRadius: 12, borderWidth: 1, borderColor: A.border, padding: 16 },
    figureValue: { fontSize: 24, fontWeight: '700', color: A.text },
    figureLabel: { fontSize: 13, color: A.muted, marginTop: 4 },
    note: { fontSize: 12, color: A.muted, marginTop: 10 },
    error: { margin: 16, color: A.red, fontSize: 14 },
});
