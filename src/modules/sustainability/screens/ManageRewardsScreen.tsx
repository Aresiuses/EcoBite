// UC-SU08: Manage reward items (Administrator)
// Add, edit, restock and switch rewards on/off. Rewards are never deleted, because past
// redemptions point at them; switching one off hides it from the student Store instead.
import React, { useCallback, useEffect, useState } from 'react';
import {
    View, Text, FlatList, StyleSheet, TouchableOpacity, RefreshControl, ActivityIndicator, Alert,
    Modal, TextInput, Switch, ScrollView, KeyboardAvoidingView, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { COLORS, REWARD_CATEGORY_ICON } from '../constants';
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

    if (loading) {
        return (
            <View style={styles.center}>
                <ActivityIndicator color={COLORS.green} />
            </View>
        );
    }

    const activeCount = rewards.filter((r) => r.is_active !== false).length;

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <View style={{ flex: 1 }}>
                    <Text style={styles.headerTitle}>Reward store</Text>
                    <Text style={styles.headerSub}>
                        {activeCount} live · {rewards.length - activeCount} hidden
                    </Text>
                </View>
                <TouchableOpacity style={styles.addBtn} onPress={openNew} activeOpacity={0.85}>
                    <Ionicons name="add" size={18} color="#fff" />
                    <Text style={styles.addText}>Add reward</Text>
                </TouchableOpacity>
            </View>

            <FlatList
                data={rewards}
                keyExtractor={(r) => String(r.id)}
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
                ListEmptyComponent={
                    <View style={styles.empty}>
                        <Ionicons name="gift-outline" size={36} color={COLORS.muted} />
                        <Text style={styles.emptyText}>No rewards yet. Tap "Add reward" to create one.</Text>
                    </View>
                }
                renderItem={({ item }) => {
                    const active = item.is_active !== false;
                    const outOfStock = (item.stock ?? 0) <= 0;
                    const icon = (REWARD_CATEGORY_ICON[item.category ?? 'other'] ?? 'star-outline') as keyof typeof Ionicons.glyphMap;
                    return (
                        <View style={[styles.card, !active && styles.cardHidden]}>
                            <View style={styles.cardTop}>
                                <View style={styles.iconBox}>
                                    <Ionicons name={icon} size={20} color={COLORS.green} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.title} numberOfLines={1}>{item.title ?? item.reward_name}</Text>
                                    {!!item.description && (
                                        <Text style={styles.desc} numberOfLines={2}>{item.description}</Text>
                                    )}
                                    <Text style={styles.meta}>
                                        {item.points_cost} pts · {item.category ?? 'other'} ·{' '}
                                        <Text style={outOfStock ? styles.metaRed : undefined}>
                                            {outOfStock ? 'out of stock' : `${item.stock} in stock`}
                                        </Text>
                                    </Text>
                                </View>
                                <View style={styles.switchCol}>
                                    <Switch
                                        value={active}
                                        disabled={busyId === item.id}
                                        onValueChange={(v) => toggleActive(item, v)}
                                        trackColor={{ true: COLORS.green, false: COLORS.border }}
                                        thumbColor="#fff"
                                    />
                                    <Text style={styles.switchLabel}>{active ? 'Live' : 'Hidden'}</Text>
                                </View>
                            </View>

                            <View style={styles.actions}>
                                <TouchableOpacity style={styles.actionBtn} onPress={() => openEdit(item)}>
                                    <Ionicons name="create-outline" size={16} color={COLORS.text} />
                                    <Text style={styles.actionText}>Edit</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={styles.actionBtn}
                                    disabled={busyId === item.id}
                                    onPress={() => restock(item)}
                                >
                                    {busyId === item.id ? (
                                        <ActivityIndicator size="small" color={COLORS.green} />
                                    ) : (
                                        <>
                                            <Ionicons name="add-circle-outline" size={16} color={COLORS.green} />
                                            <Text style={[styles.actionText, { color: COLORS.green }]}>
                                                Restock +{RESTOCK_AMOUNT}
                                            </Text>
                                        </>
                                    )}
                                </TouchableOpacity>
                            </View>
                        </View>
                    );
                }}
                ListFooterComponent={
                    <Text style={styles.footnote}>
                        Hidden rewards disappear from the student Store but stay in students' redemption history.
                    </Text>
                }
            />

            {/* Add / edit form */}
            <Modal visible={!!form} transparent animationType="slide" onRequestClose={() => setForm(null)}>
                <KeyboardAvoidingView
                    style={styles.backdrop}
                    behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                >
                    <View style={styles.sheet}>
                        <View style={styles.sheetHeader}>
                            <Text style={styles.sheetTitle}>{form?.id === null ? 'Add reward' : 'Edit reward'}</Text>
                            <TouchableOpacity onPress={() => setForm(null)} hitSlop={10}>
                                <Ionicons name="close" size={22} color={COLORS.muted} />
                            </TouchableOpacity>
                        </View>

                        {form && (
                            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>
                                <Field label="Reward name">
                                    <TextInput
                                        style={styles.input}
                                        value={form.title}
                                        onChangeText={(t) => setForm({ ...form, title: t })}
                                        placeholder="e.g. RM 5.00 Cafeteria Voucher"
                                        placeholderTextColor={COLORS.muted}
                                    />
                                </Field>

                                <Field label="Description (optional)">
                                    <TextInput
                                        style={[styles.input, { height: 70, textAlignVertical: 'top' }]}
                                        value={form.description}
                                        onChangeText={(t) => setForm({ ...form, description: t })}
                                        placeholder="Where and how students use it"
                                        placeholderTextColor={COLORS.muted}
                                        multiline
                                    />
                                </Field>

                                <Field label="Category">
                                    <View style={styles.chips}>
                                        {CATEGORIES.map((c) => (
                                            <TouchableOpacity
                                                key={c}
                                                style={[styles.chip, form.category === c && styles.chipActive]}
                                                onPress={() => setForm({ ...form, category: c })}
                                            >
                                                <Text style={[styles.chipText, form.category === c && styles.chipTextActive]}>
                                                    {c}
                                                </Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>
                                </Field>

                                <View style={{ flexDirection: 'row', gap: 12 }}>
                                    <View style={{ flex: 1 }}>
                                        <Field label="Points cost">
                                            <TextInput
                                                style={styles.input}
                                                value={form.points_cost}
                                                onChangeText={(t) => setForm({ ...form, points_cost: t })}
                                                keyboardType="number-pad"
                                                placeholder="50"
                                                placeholderTextColor={COLORS.muted}
                                            />
                                        </Field>
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Field label="Stock">
                                            <TextInput
                                                style={styles.input}
                                                value={form.stock}
                                                onChangeText={(t) => setForm({ ...form, stock: t })}
                                                keyboardType="number-pad"
                                                placeholder="20"
                                                placeholderTextColor={COLORS.muted}
                                            />
                                        </Field>
                                    </View>
                                </View>

                                <TouchableOpacity
                                    style={[styles.saveBtn, saving && { opacity: 0.7 }]}
                                    disabled={saving}
                                    onPress={save}
                                >
                                    {saving ? (
                                        <ActivityIndicator color="#fff" />
                                    ) : (
                                        <Text style={styles.saveText}>{form.id === null ? 'Add reward' : 'Save changes'}</Text>
                                    )}
                                </TouchableOpacity>
                            </ScrollView>
                        )}
                    </View>
                </KeyboardAvoidingView>
            </Modal>
        </View>
    );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <View style={{ gap: 6 }}>
            <Text style={styles.label}>{label}</Text>
            {children}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bg },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.bg },
    header: {
        flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4,
    },
    headerTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text },
    headerSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
    addBtn: {
        flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.green,
        paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10,
    },
    addText: { color: '#fff', fontWeight: '800', fontSize: 13 },
    list: { padding: 16, paddingBottom: 32, gap: 12 },
    empty: { alignItems: 'center', gap: 8, paddingTop: 60 },
    emptyText: { color: COLORS.muted, fontSize: 13, textAlign: 'center' },
    card: {
        backgroundColor: COLORS.card, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14, gap: 12,
    },
    cardHidden: { opacity: 0.6 },
    cardTop: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
    iconBox: {
        width: 40, height: 40, borderRadius: 10, backgroundColor: COLORS.greenLight,
        alignItems: 'center', justifyContent: 'center',
    },
    title: { fontSize: 15, fontWeight: '800', color: COLORS.text },
    desc: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
    meta: { fontSize: 11, color: COLORS.amber, marginTop: 4, fontWeight: '600' },
    metaRed: { color: COLORS.red },
    switchCol: { alignItems: 'center', gap: 2 },
    switchLabel: { fontSize: 10, color: COLORS.muted, fontWeight: '600' },
    actions: { flexDirection: 'row', gap: 10 },
    actionBtn: {
        flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
        borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingVertical: 9, minHeight: 38,
    },
    actionText: { fontSize: 13, fontWeight: '700', color: COLORS.text },
    footnote: { fontSize: 11, color: COLORS.muted, lineHeight: 16, marginTop: 4 },
    backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end' },
    sheet: {
        backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20,
        padding: 20, paddingBottom: 34, maxHeight: '90%',
    },
    sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
    sheetTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text },
    label: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
    input: {
        borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10,
        fontSize: 14, color: COLORS.text, backgroundColor: COLORS.bg,
    },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
        paddingVertical: 7, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1,
        borderColor: COLORS.border, backgroundColor: COLORS.card,
    },
    chipActive: { backgroundColor: COLORS.greenLight, borderColor: COLORS.green },
    chipText: { fontSize: 12, color: COLORS.muted, fontWeight: '600', textTransform: 'capitalize' },
    chipTextActive: { color: COLORS.greenDark, fontWeight: '800' },
    saveBtn: {
        backgroundColor: COLORS.green, borderRadius: 12, paddingVertical: 13, alignItems: 'center', marginTop: 4,
    },
    saveText: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
