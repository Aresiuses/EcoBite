// UC-SU08: Manage reward items (Administrator)
// Add, edit, restock and switch rewards on/off. Rewards are never deleted, because past
// redemptions point at them; switching one off hides it from the student Store instead.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Switch, Text, View, Platform } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { AdminScroll, Button, C, Chip, ChipRow, Field, LoadingCards, NothingHere, S, Section, Sheet, Table, Tag, TagRow, t } from '../../../ui';
import { Reward } from '../types';

const CATEGORIES = ['voucher', 'container', 'merch', 'other'] as const;
const RESTOCK_AMOUNT = 10;

interface FormState {
    id: number | null; // null = new reward
    title: string;
    description: string;
    category: string;
    points_cost: string;
    stock: string;
}

const EMPTY_FORM: FormState = {
    id: null,
    title: '',
    description: '',
    category: 'voucher',
    points_cost: '',
    stock: '',
};

function isWholeNumber(text: string): boolean {
    return /^\d+$/.test(text.trim());
}

export default function ManageRewardsScreen() {
    const [rewards, setRewards] = useState<Reward[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [busyId, setBusyId] = useState<number | null>(null);
    const [form, setForm] = useState<FormState | null>(null);
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => {
        const { data, error } = await supabase
            .from('reward_store')
            .select('*')
            .order('is_active', { ascending: false })
            .order('points_cost', { ascending: true });
        if (error) {
            Alert.alert('Could not load rewards', error.message);
        } else {
            setRewards((data ?? []) as Reward[]);
        }
        setLoading(false);
        setRefreshing(false);
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    function openNew() {
        setForm({ ...EMPTY_FORM });
    }

    function openEdit(r: Reward) {
        setForm({
            id: r.id,
            title: r.title ?? r.reward_name ?? '',
            description: r.description ?? '',
            category: r.category ?? 'voucher',
            points_cost: String(r.points_cost ?? ''),
            stock: String(r.stock ?? 0),
        });
    }

    async function save() {
        if (!form) return;
        const title = form.title.trim();
        if (!title) {
            Alert.alert('Missing name', 'Please enter a reward name.');
            return;
        }
        if (!isWholeNumber(form.points_cost) || Number(form.points_cost) <= 0) {
            Alert.alert('Invalid points', 'Points cost must be a whole number above 0.');
            return;
        }
        if (!isWholeNumber(form.stock)) {
            Alert.alert('Invalid stock', 'Stock must be a whole number (0 or more).');
            return;
        }

        const row = {
            title,
            reward_name: title,
            description: form.description.trim() || null,
            category: form.category,
            points_cost: Number(form.points_cost),
            stock: Number(form.stock),
        };

        setSaving(true);
        const { error } = form.id === null
            ? await supabase.from('reward_store').insert({ ...row, is_active: true })
            : await supabase.from('reward_store').update(row).eq('id', form.id);
        setSaving(false);

        if (error) {
            Alert.alert('Could not save', error.message);
            return;
        }
        setForm(null);
        load();
    }

    async function toggleActive(r: Reward, value: boolean) {
        setBusyId(r.id);
        const { error } = await supabase.from('reward_store').update({ is_active: value }).eq('id', r.id);
        setBusyId(null);
        if (error) {
            Alert.alert('Could not update', error.message);
            return;
        }
        setRewards((prev) => prev.map((x) => (x.id === r.id ? { ...x, is_active: value } : x)));
    }

    async function restock(r: Reward) {
        setBusyId(r.id);
        const newStock = (r.stock ?? 0) + RESTOCK_AMOUNT;
        const { error } = await supabase.from('reward_store').update({ stock: newStock }).eq('id', r.id);
        setBusyId(null);
        if (error) {
            Alert.alert('Could not restock', error.message);
            return;
        }
        setRewards((prev) => prev.map((x) => (x.id === r.id ? { ...x, stock: newStock } : x)));
    }

    if (loading) return <AdminScroll><LoadingCards count={2} /></AdminScroll>;

    const activeCount = rewards.filter((r) => r.is_active !== false).length;

    return (
        <AdminScroll refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }}>
            <Section title="Reward store" right={<Button icon="add" label="Add reward" onPress={openNew} />}>
                <Text style={[t.body, styles.sub]}>{activeCount} live, {rewards.length - activeCount} hidden</Text>
                {rewards.length === 0 ? <NothingHere>No rewards yet. Press "Add reward" to create one.</NothingHere> : (
                    <Table
                        columns={[
                            { label: 'Reward', flex: 5 }, { label: 'Category', width: 84, showLabel: true }, { label: 'Points', width: 72, showLabel: true },
                            { label: 'Stock', width: 112, showLabel: true }, { label: 'In the student Store', width: 128, showLabel: true }, { label: '', width: 252, end: true },
                        ]}
                        rows={rewards.map((item) => {
                            const active = item.is_active !== false;
                            const outOfStock = (item.stock ?? 0) <= 0;
                            const name = item.title ?? item.reward_name ?? '';
                            return {
                                key: String(item.id),
                                cells: [
                                    <View>
                                        <Text style={[t.strong, !active && { color: C.inkSoft }]}>{name}</Text>
                                        {!!item.description && <Text style={[t.small, { color: C.inkSoft }]}>{item.description}</Text>}
                                    </View>,
                                    <Text style={t.body}>{capital(item.category ?? 'other')}</Text>,
                                    <Text style={t.body}>{item.points_cost} pts</Text>,
                                    outOfStock ? <TagRow><Tag tone="danger" label="Out of stock" /></TagRow> : <Text style={t.body}>{item.stock} in stock</Text>,
                                    <View style={styles.live}>
                                        <Switch
                                            value={active} disabled={busyId === item.id} onValueChange={(v) => toggleActive(item, v)}
                                            accessibilityLabel={`Show ${name} in the Store`} trackColor={{ true: C.action, false: C.field }} thumbColor={C.card} {...WEB_THUMB}
                                        />
                                        <Text style={active ? t.strong : t.body}>{active ? 'Live' : 'Hidden'}</Text>
                                    </View>,
                                    <View style={styles.actions}>
                                        <Button kind="quiet" icon="create-outline" label="Edit" onPress={() => openEdit(item)} />
                                        <Button kind="outline" icon="add" label={`Restock +${RESTOCK_AMOUNT}`} loading={busyId === item.id} onPress={() => restock(item)} style={{ minWidth: 160 }} />
                                    </View>,
                                ],
                            };
                        })}
                    />
                )}
                <Text style={[t.small, { color: C.inkSoft, marginTop: S.md }]}>
                    Hidden rewards disappear from the student Store but stay in students' redemption history.
                </Text>
            </Section>

            {/* Add / edit form */}
            <Sheet visible={!!form} onClose={() => setForm(null)}>
                {form ? (
                    <View style={{ gap: S.lg }}>
                        <Text style={t.title} accessibilityRole="header">{form.id === null ? 'Add reward' : 'Edit reward'}</Text>
                        <Field label="Reward name" value={form.title} onChangeText={(v) => setForm({ ...form, title: v })} placeholder="e.g. RM 5.00 Cafeteria Voucher" />
                        <Field label="Description (optional)" value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} placeholder="Where and how students use it" multiline />
                        <View style={{ gap: S.xs }}>
                            <Text style={t.strong}>Category</Text>
                            <ChipRow>
                                {CATEGORIES.map((k) => <Chip key={k} label={capital(k)} active={form.category === k} onPress={() => setForm({ ...form, category: k })} />)}
                            </ChipRow>
                        </View>
                        <View style={{ flexDirection: 'row', gap: S.md }}>
                            <View style={{ flex: 1 }}>
                                <Field label="Points cost" value={form.points_cost} onChangeText={(v) => setForm({ ...form, points_cost: v })} keyboardType="number-pad" placeholder="50" />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Field label="Stock" value={form.stock} onChangeText={(v) => setForm({ ...form, stock: v })} keyboardType="number-pad" placeholder="20" />
                            </View>
                        </View>
                        <View style={{ gap: S.xs }}>
                            <Button label={form.id === null ? 'Add reward' : 'Save changes'} loading={saving} onPress={save} />
                            <Button kind="quiet" label="Close" onPress={() => setForm(null)} />
                        </View>
                    </View>
                ) : null}
            </Sheet>
        </AdminScroll>
    );
}

const WEB_THUMB = Platform.OS === 'web' ? { activeThumbColor: C.card } : null; // the browser's own "on" knob is teal

function capital(text: string): string {
    return text ? text[0].toUpperCase() + text.slice(1) : text;
}

const styles = StyleSheet.create({
    sub: { color: C.inkSoft, marginTop: -S.sm, marginBottom: S.md },
    live: { flexDirection: 'row', alignItems: 'center', gap: S.sm, minHeight: 44 },
    actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: S.md },
});
