import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { rm } from '../../lib/money';
import { AdminScroll, C, Card, Columns, LoadingCards, Notice, S, Section, StatRow, t } from '../../ui';
import { AdminPage, Overview } from './types';

interface Props {
    data: Overview | null;
    error: string | null;
    onOpen: (page: AdminPage) => void;
}

export default function OverviewPage({ data, error, onOpen }: Props) {
    if (!data) {
        return (
            <AdminScroll>
                {error
                    ? <Notice icon="cloud-offline-outline" tone="danger" live title={`Could not load the overview: ${error}`} text="Has supabase/migrations/admin_panel.sql been run?" />
                    : <LoadingCards count={2} />}
            </AdminScroll>
        );
    }
    const tasks: { page: AdminPage; count: number; one: string; many?: string; hint: string }[] = [
        { page: 'reports' as const, count: data.food_reports, one: 'food report', hint: 'Uphold or dismiss' },
        { page: 'tapau' as const, count: data.tapau_disputes, one: 'Tapau Buddy dispute', hint: 'Decide who was at fault' },
        { page: 'appeals' as const, count: data.appeals, one: 'appeal', hint: 'From stalls and suspended students' },
        { page: 'finance' as const, count: data.refunds, one: 'refund request', hint: 'Approve or deny' },
        { page: 'stalls' as const, count: data.stalls_suspended, one: 'stall suspended or on hold', many: 'stalls suspended or on hold', hint: 'Check and reinstate' },
    ].filter((task) => task.count > 0);

    const figures = [
        { label: 'Meals rescued', value: String(data.meals_month) },
        { label: 'CO₂e prevented', value: `${Number(data.co2_month).toFixed(1)} kg` },
        { label: 'Tapau Buddy meals', value: String(data.tapau_month) },
        { label: 'Active subscribers', value: String(data.subscribers) },
        { label: 'Pay Forward pool', value: rm(data.payforward_pool) },
    ];

    return (
        <AdminScroll>
            <Columns
                side={(
                    <Section title="This month">
                        <Card style={{ paddingVertical: S.sm }}>
                            {figures.map((f, i) => <StatRow key={f.label} label={f.label} value={f.value} last={i === figures.length - 1} />)}
                        </Card>
                        <Text style={[t.small, { color: C.inkSoft }]}>Subscribers and the Pay Forward pool show today's totals.</Text>
                    </Section>
                )}
            >
                <Section title="Needs your decision">
                    {tasks.length === 0 ? (
                        <Card style={s.done}>
                            <Ionicons name="checkmark-circle-outline" size={24} color={C.ink} />
                            <Text style={t.strong}>Nothing is waiting for you.</Text>
                        </Card>
                    ) : (
                        <Card style={{ padding: 0 }}>
                            {tasks.map((task, i) => {
                                const label = task.count === 1 ? task.one : task.many ?? `${task.one}s`;
                                return (
                                    <Pressable
                                        key={task.page} onPress={() => onOpen(task.page)} accessibilityRole="button" accessibilityLabel={`${task.count} ${label}. ${task.hint}`}
                                        style={(state) => [s.task, i > 0 && s.line, (state.pressed || (state as { hovered?: boolean }).hovered) && { backgroundColor: C.ground }]}
                                    >
                                        <Text style={[t.display, s.count]}>{task.count}</Text>
                                        <View style={{ flex: 1 }}>
                                            <Text style={t.button}>{label[0].toUpperCase() + label.slice(1)}</Text>
                                            <Text style={[t.body, { color: C.inkSoft }]}>{task.hint}</Text>
                                        </View>
                                        <Ionicons name="chevron-forward" size={20} color={C.action} />
                                    </Pressable>
                                );
                            })}
                        </Card>
                    )}
                </Section>
            </Columns>
        </AdminScroll>
    );
}

const s = StyleSheet.create({
    task: { flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: 80, paddingVertical: S.md, paddingHorizontal: S.lg },
    line: { borderTopWidth: 1, borderTopColor: C.line },
    count: { minWidth: 44, textAlign: 'right', marginRight: S.xs },
    done: { flexDirection: 'row', alignItems: 'center', gap: S.md, backgroundColor: C.leafTint },
});
