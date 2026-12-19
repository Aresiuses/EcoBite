// v1.2 Admin "Finance" tab: subscription prices + festival discounts, refund review,
// Pay Forward Day and stall payouts. All writes go through admin-only RPCs / RLS.
import React, { useCallback, useEffect, useState } from 'react';
import {
    View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, RefreshControl, TextInput,
    Switch, Modal, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { usePayForwardStatus, usePlanPrices } from '../hooks/useMembership';
import { FestivalPromotion, FinanceSummary, PayoutRow, PlanId, RefundRequestRow } from '../types';
import { COLORS, formatDate, formatPlainDate, malaysiaToday, payForwardDateChoices, rm } from '../utils';

type Section = 'pricing' | 'refunds' | 'payforward';

const FESTIVAL_PRESETS = ['Chinese New Year', 'Hari Raya Aidilfitri', 'Hari Raya Haji', 'Deepavali', 'Christmas', 'Merdeka'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default function AdminFinanceScreen() {
    const [section, setSection] = useState<Section>('pricing');
    const [key, setKey] = useState(0);
    const [summary, setSummary] = useState<FinanceSummary | null>(null);
    const [refreshing, setRefreshing] = useState(false);

    const loadSummary = useCallback(async () => {
        const { data, error } = await supabase.rpc('admin_finance_summary');
        if (error) {
            console.warn('[finance] summary failed:', error.message);
            return;
        }
        setSummary(data as FinanceSummary);
    }, []);

    useEffect(() => {
        loadSummary();
    }, [loadSummary, key]);

    async function toggleRequire(value: boolean) {
        const { error } = await supabase.from('membership_settings').update({ require_subscription: value, updated_at: new Date().toISOString() }).eq('id', 1);
        if (error) return Alert.alert('Could not update', error.message);
        setKey((k) => k + 1);
    }

    return (
        <ScrollView
            style={styles.container}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            refreshControl={
                <RefreshControl
                    refreshing={refreshing}
                    onRefresh={() => {
                        setRefreshing(true);
                        setKey((k) => k + 1);
                        setTimeout(() => setRefreshing(false), 600);
                    }}
                />
            }
        >
            <Text style={styles.header}>Finance</Text>
            <Text style={styles.demo}>Demo payments: figures are test data, no real money moves.</Text>

            {summary && (
                <>
                    <View style={styles.stats}>
                        <Stat label="Active members" value={String(summary.active_subscribers)} />
                        <Stat label="This month" value={rm(summary.subscription_revenue_month)} />
                        <Stat label="All time" value={rm(summary.subscription_revenue_total)} />
                        <Stat label="Refunded" value={rm(summary.refunded_total)} />
                    </View>
                    <View style={styles.switchRow}>
                        <View style={{ flex: 1 }}>
                            <Text style={styles.switchTitle}>Require subscription to reserve</Text>
                            <Text style={styles.switchSub}>Turn off to let every student reserve (e.g. for a demo).</Text>
                        </View>
                        <Switch
                            value={summary.require_subscription}
                            onValueChange={toggleRequire}
                            trackColor={{ true: COLORS.green, false: COLORS.border }}
                        />
                    </View>
                </>
            )}

            <View style={styles.segment}>
                {([
                    ['pricing', 'Pricing'],
                    ['refunds', `Refunds${summary?.pending_refunds ? ` (${summary.pending_refunds})` : ''}`],
                    ['payforward', 'Pay Forward'],
                ] as [Section, string][]).map(([k, label]) => (
                    <TouchableOpacity key={k} style={[styles.segBtn, section === k && styles.segBtnOn]} onPress={() => setSection(k)}>
                        <Text style={[styles.segText, section === k && styles.segTextOn]}>{label}</Text>
                    </TouchableOpacity>
                ))}
            </View>

            {section === 'pricing' && <PricingSection refreshKey={key} />}
            {section === 'refunds' && <RefundsSection refreshKey={key} onChanged={() => setKey((k) => k + 1)} />}
            {section === 'payforward' && <PayForwardSection refreshKey={key} />}
        </ScrollView>
    );
}

// ---------------------------------------------------------------------------------------------
// Pricing: base prices + festival discounts
// ---------------------------------------------------------------------------------------------
function PricingSection({ refreshKey }: { refreshKey: number }) {
    const [localKey, setLocalKey] = useState(0);
    const { prices } = usePlanPrices(refreshKey + localKey);
    const [draft, setDraft] = useState<Record<string, string>>({});
    const [promos, setPromos] = useState<FestivalPromotion[]>([]);
    const [form, setForm] = useState({ name: '', starts: malaysiaToday(), ends: malaysiaToday(), percent: '20', monthly: true, annual: true });
    const [saving, setSaving] = useState(false);

    const loadPromos = useCallback(async () => {
        const { data, error } = await supabase.from('festival_promotions').select('*').order('starts_on', { ascending: false });
        if (error) return console.warn('[finance] promos failed:', error.message);
        setPromos((data ?? []) as FestivalPromotion[]);
    }, []);

    useEffect(() => {
        loadPromos();
    }, [loadPromos, refreshKey, localKey]);

    async function savePrice(plan: PlanId) {
        const value = Number(draft[plan]);
        if (!Number.isFinite(value) || value < 0) return Alert.alert('Invalid price', 'Enter a number like 1.00');
        const { error } = await supabase.rpc('admin_set_plan_price', { p_plan: plan, p_price: value });
        if (error) return Alert.alert('Could not save', error.message);
        setDraft((d) => ({ ...d, [plan]: '' }));
        setLocalKey((k) => k + 1);
    }

    async function addPromo() {
        const percent = Number(form.percent);
        if (!form.name.trim()) return Alert.alert('Missing name', 'e.g. Chinese New Year');
        if (!DATE_RE.test(form.starts) || !DATE_RE.test(form.ends)) return Alert.alert('Invalid dates', 'Use YYYY-MM-DD, e.g. 2027-02-06');
        if (form.ends < form.starts) return Alert.alert('Invalid dates', 'End date must be on or after the start date.');
        if (!Number.isInteger(percent) || percent < 1 || percent > 100) return Alert.alert('Invalid discount', 'Whole number from 1 to 100.');
        const applies = [form.monthly && 'monthly', form.annual && 'annual'].filter(Boolean) as PlanId[];
        if (applies.length === 0) return Alert.alert('Pick a plan', 'Apply the discount to at least one plan.');
        setSaving(true);
        const { error } = await supabase.from('festival_promotions').insert({
            name: form.name.trim(), starts_on: form.starts, ends_on: form.ends, discount_percent: percent, applies_to: applies,
        });
        setSaving(false);
        if (error) return Alert.alert('Could not add', error.message);
        setForm((f) => ({ ...f, name: '' }));
        setLocalKey((k) => k + 1);
    }

    async function togglePromo(p: FestivalPromotion, value: boolean) {
        const { error } = await supabase.from('festival_promotions').update({ is_active: value }).eq('id', p.id);
        if (error) return Alert.alert('Could not update', error.message);
        setLocalKey((k) => k + 1);
    }

    function deletePromo(p: FestivalPromotion) {
        Alert.alert('Delete promotion?', `"${p.name}" will be removed.`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Delete', style: 'destructive', onPress: async () => {
                    const { error } = await supabase.from('festival_promotions').delete().eq('id', p.id);
                    if (error) return Alert.alert('Could not delete', error.message);
                    setLocalKey((k) => k + 1);
                },
            },
        ]);
    }

    const today = malaysiaToday();

    return (
        <View>
            <Text style={styles.section}>Subscription prices</Text>
            {prices.map((p) => (
                <View key={p.plan} style={styles.card}>
                    <View style={styles.rowBetween}>
                        <Text style={styles.cardTitle}>{p.label}</Text>
                        <Text style={styles.cardValue}>
                            {rm(p.base_price)}
                            {p.discount_percent > 0 ? `  →  ${rm(p.price)} now (${p.promo_name})` : ''}
                        </Text>
                    </View>
                    <View style={styles.inlineRow}>
                        <TextInput
                            style={[styles.input, { flex: 1 }]}
                            keyboardType="decimal-pad"
                            placeholder={`New base price (now ${Number(p.base_price).toFixed(2)})`}
                            value={draft[p.plan] ?? ''}
                            onChangeText={(t) => setDraft((d) => ({ ...d, [p.plan]: t }))}
                        />
                        <TouchableOpacity style={[styles.smallBtn, !draft[p.plan] && { opacity: 0.5 }]} disabled={!draft[p.plan]} onPress={() => savePrice(p.plan)}>
                            <Text style={styles.smallBtnText}>Save</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            ))}

            <Text style={styles.section}>Festival discounts</Text>
            <View style={styles.card}>
                <Text style={styles.label}>Festival</Text>
                <View style={styles.chips}>
                    {FESTIVAL_PRESETS.map((n) => (
                        <TouchableOpacity key={n} style={[styles.chip, form.name === n && styles.chipOn]} onPress={() => setForm((f) => ({ ...f, name: n }))}>
                            <Text style={[styles.chipText, form.name === n && styles.chipTextOn]}>{n}</Text>
                        </TouchableOpacity>
                    ))}
                </View>
                <TextInput style={styles.input} placeholder="Or type a name" value={form.name} onChangeText={(t) => setForm((f) => ({ ...f, name: t }))} />
                <View style={styles.inlineRow}>
                    <View style={{ flex: 1 }}>
                        <Text style={styles.label}>Starts (YYYY-MM-DD)</Text>
                        <TextInput style={styles.input} value={form.starts} onChangeText={(t) => setForm((f) => ({ ...f, starts: t }))} autoCapitalize="none" />
                    </View>
                    <View style={{ flex: 1 }}>
                        <Text style={styles.label}>Ends (YYYY-MM-DD)</Text>
                        <TextInput style={styles.input} value={form.ends} onChangeText={(t) => setForm((f) => ({ ...f, ends: t }))} autoCapitalize="none" />
                    </View>
                </View>
                <View style={styles.inlineRow}>
                    <View style={{ flex: 1 }}>
                        <Text style={styles.label}>Discount %</Text>
                        <TextInput style={styles.input} keyboardType="number-pad" value={form.percent} onChangeText={(t) => setForm((f) => ({ ...f, percent: t }))} />
                    </View>
                    <View style={{ flex: 1, justifyContent: 'flex-end', gap: 6 }}>
                        <TouchableOpacity style={styles.checkRow} onPress={() => setForm((f) => ({ ...f, monthly: !f.monthly }))}>
                            <Ionicons name={form.monthly ? 'checkbox' : 'square-outline'} size={18} color={COLORS.green} />
                            <Text style={styles.checkText}>Monthly</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.checkRow} onPress={() => setForm((f) => ({ ...f, annual: !f.annual }))}>
                            <Ionicons name={form.annual ? 'checkbox' : 'square-outline'} size={18} color={COLORS.green} />
                            <Text style={styles.checkText}>Annual</Text>
                        </TouchableOpacity>
                    </View>
                </View>
                <TouchableOpacity style={styles.primaryBtn} onPress={addPromo} disabled={saving}>
                    <Text style={styles.primaryBtnText}>{saving ? 'Adding…' : '+ Add festival discount'}</Text>
                </TouchableOpacity>
                <Text style={styles.hint}>If two promotions overlap, students get the bigger discount.</Text>
            </View>

            {promos.map((p) => {
                const live = p.is_active && today >= p.starts_on && today <= p.ends_on;
                return (
                    <View key={p.id} style={[styles.card, live && { borderColor: COLORS.pink }]}>
                        <View style={styles.rowBetween}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.cardTitle}>{p.name} · {p.discount_percent}% off{live ? '  🟢 live' : ''}</Text>
                                <Text style={styles.meta}>
                                    {formatPlainDate(p.starts_on)} – {formatPlainDate(p.ends_on)} · {p.applies_to.join(' & ')}
                                </Text>
                            </View>
                            <Switch value={p.is_active} onValueChange={(v) => togglePromo(p, v)} trackColor={{ true: COLORS.green, false: COLORS.border }} />
                        </View>
                        <TouchableOpacity onPress={() => deletePromo(p)}>
                            <Text style={styles.deleteText}>Delete</Text>
                        </TouchableOpacity>
                    </View>
                );
            })}
        </View>
    );
}

// ---------------------------------------------------------------------------------------------
// Refunds
// ---------------------------------------------------------------------------------------------
function RefundsSection({ refreshKey, onChanged }: { refreshKey: number; onChanged: () => void }) {
    const [rows, setRows] = useState<RefundRequestRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [target, setTarget] = useState<{ row: RefundRequestRow; decision: 'approved' | 'denied' } | null>(null);
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc('admin_list_refunds');
        if (error) Alert.alert('Could not load refunds', error.message);
        setRows(((data ?? []) as RefundRequestRow[]).map((r) => ({ ...r, amount: Number(r.amount), claimed_now: Number(r.claimed_now) })));
        setLoading(false);
    }, []);

    useEffect(() => {
        load();
    }, [load, refreshKey]);

    async function decide() {
        if (!target) return;
        setBusy(true);
        const { error } = await supabase.rpc('admin_review_refund', {
            p_request_id: target.row.id, p_decision: target.decision, p_note: note.trim() || null,
        });
        setBusy(false);
        if (error) return Alert.alert('Could not save', error.message);
        setTarget(null);
        setNote('');
        load();
        onChanged();
    }

    if (loading) return <ActivityIndicator style={{ marginTop: 20 }} color={COLORS.green} />;

    return (
        <View>
            {rows.length === 0 && <Text style={styles.empty}>No refund requests yet.</Text>}
            {rows.map((r) => (
                <View key={r.id} style={styles.card}>
                    <View style={styles.rowBetween}>
                        <Text style={styles.cardTitle}>{r.student_name || r.student_email || 'Student'}</Text>
                        <Text style={[styles.badge, r.status === 'pending' ? styles.badgePending : r.status === 'approved' ? styles.badgeOk : styles.badgeNo]}>
                            {r.status}
                        </Text>
                    </View>
                    <Text style={styles.meta}>
                        {r.plan} · {rm(r.amount)} · {formatDate(r.starts_at)} – {formatDate(r.ends_at)}
                    </Text>
                    <Text style={[styles.meta, { color: r.claimed_now > 0 ? COLORS.red : COLORS.greenDark, fontWeight: '700' }]}>
                        {r.claimed_now} meal{r.claimed_now === 1 ? '' : 's'} collected in this period
                        {r.claimed_now > 0 ? ' · not eligible' : ' · eligible'}
                    </Text>
                    {!!r.reason && <Text style={styles.reason}>"{r.reason}"</Text>}
                    {!!r.admin_note && <Text style={styles.meta}>Note: {r.admin_note}</Text>}
                    {r.status === 'pending' && (
                        <View style={styles.inlineRow}>
                            <TouchableOpacity style={[styles.decBtn, { backgroundColor: COLORS.green }]} onPress={() => setTarget({ row: r, decision: 'approved' })}>
                                <Text style={styles.decText}>Approve</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={[styles.decBtn, { backgroundColor: '#f1f5f9' }]} onPress={() => setTarget({ row: r, decision: 'denied' })}>
                                <Text style={[styles.decText, { color: '#334155' }]}>Deny</Text>
                            </TouchableOpacity>
                        </View>
                    )}
                </View>
            ))}

            <Modal visible={!!target} transparent animationType="fade" onRequestClose={() => setTarget(null)}>
                <View style={styles.backdrop}>
                    <View style={styles.modal}>
                        <Text style={styles.modalTitle}>{target?.decision === 'approved' ? 'Approve refund' : 'Deny refund'}</Text>
                        <Text style={styles.meta}>{target ? `${rm(target.row.amount)} to ${target.row.student_email ?? 'student'}` : ''}</Text>
                        <TextInput
                            style={[styles.input, { minHeight: 70, textAlignVertical: 'top', marginTop: 10 }]}
                            placeholder="Note to the student (optional)"
                            value={note}
                            onChangeText={setNote}
                            multiline
                        />
                        <View style={styles.inlineRow}>
                            <TouchableOpacity style={[styles.decBtn, { backgroundColor: '#f1f5f9' }]} onPress={() => setTarget(null)} disabled={busy}>
                                <Text style={[styles.decText, { color: '#334155' }]}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.decBtn, { backgroundColor: target?.decision === 'approved' ? COLORS.green : COLORS.red }]}
                                onPress={decide}
                                disabled={busy}
                            >
                                {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.decText}>Confirm</Text>}
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </View>
    );
}

// ---------------------------------------------------------------------------------------------
// Pay Forward: date for this month + stall payouts + recent donations
// ---------------------------------------------------------------------------------------------
function PayForwardSection({ refreshKey }: { refreshKey: number }) {
    const [localKey, setLocalKey] = useState(0);
    const { status } = usePayForwardStatus(refreshKey + localKey);
    const [payouts, setPayouts] = useState<PayoutRow[]>([]);
    const [donations, setDonations] = useState<{ id: string; amount: number; message: string | null; is_anonymous: boolean; created_at: string }[]>([]);

    const load = useCallback(async () => {
        const [p, d] = await Promise.all([
            supabase.rpc('admin_payforward_payouts'),
            supabase.from('payforward_donations').select('id, amount, message, is_anonymous, created_at').order('created_at', { ascending: false }).limit(15),
        ]);
        if (p.error) console.warn('[finance] payouts failed:', p.error.message);
        setPayouts(((p.data ?? []) as PayoutRow[]).map((r) => ({ ...r, owed: Number(r.owed), meals: Number(r.meals) })));
        setDonations(((d.data ?? []) as any[]).map((r) => ({ ...r, amount: Number(r.amount) })));
    }, []);

    useEffect(() => {
        load();
    }, [load, refreshKey, localKey]);

    async function setDate(date: string | null) {
        const { error } = await supabase.rpc('admin_set_payforward_date', { p_date: date });
        if (error) return Alert.alert('Could not set date', error.message);
        setLocalKey((k) => k + 1);
    }

    function settle(row: PayoutRow) {
        Alert.alert('Mark as paid?', `Confirm you have paid ${row.stall_name ?? 'this stall'} ${rm(row.owed)} for ${row.meals} Pay Forward meal${row.meals === 1 ? '' : 's'}.`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Mark paid', onPress: async () => {
                    const { error } = await supabase.rpc('admin_settle_payforward', { p_vendor_id: row.vendor_id });
                    if (error) return Alert.alert('Could not settle', error.message);
                    setLocalKey((k) => k + 1);
                },
            },
        ]);
    }

    const choices = payForwardDateChoices();

    return (
        <View>
            <View style={[styles.card, { backgroundColor: COLORS.pinkLight, borderColor: '#fbcfe8' }]}>
                <Text style={styles.cardTitle}>Pool balance: {rm(status?.balance)}</Text>
                <Text style={styles.meta}>
                    Donated this month {rm(status?.donated_this_month)} · {status?.meals_covered_this_month ?? 0} meals covered
                </Text>
            </View>

            <Text style={styles.section}>Pay Forward Day this month</Text>
            <View style={styles.card}>
                <Text style={styles.cardTitle}>
                    {status ? formatPlainDate(status.promo_date) : '—'}
                    {status?.is_override ? '  (changed by admin)' : '  (default: last day)'}
                </Text>
                <Text style={styles.hint}>
                    You can move it to another day in the last 7 days of this month. Next month goes back to the last day automatically.
                </Text>
                <View style={styles.chips}>
                    {choices.map((d) => {
                        const on = status?.promo_date === d;
                        return (
                            <TouchableOpacity key={d} style={[styles.chip, on && styles.chipOn]} onPress={() => setDate(d)}>
                                <Text style={[styles.chipText, on && styles.chipTextOn]}>{formatPlainDate(d)}</Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>
                {choices.length === 0 && <Text style={styles.meta}>The last week of this month has already passed.</Text>}
                {status?.is_override && (
                    <TouchableOpacity onPress={() => setDate(null)}>
                        <Text style={styles.linkText}>Reset to default (last day of the month)</Text>
                    </TouchableOpacity>
                )}
            </View>

            <Text style={styles.section}>Owed to stalls</Text>
            {payouts.length === 0 && <Text style={styles.empty}>Nothing owed right now.</Text>}
            {payouts.map((p) => (
                <View key={p.vendor_id} style={[styles.card, styles.rowBetween]}>
                    <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle}>{p.stall_name ?? 'Stall'}</Text>
                        <Text style={styles.meta}>{p.meals} meal{p.meals === 1 ? '' : 's'} collected under Pay Forward</Text>
                    </View>
                    <Text style={styles.cardValue}>{rm(p.owed)}</Text>
                    <TouchableOpacity style={styles.smallBtn} onPress={() => settle(p)}>
                        <Text style={styles.smallBtnText}>Paid</Text>
                    </TouchableOpacity>
                </View>
            ))}

            <Text style={styles.section}>Recent donations</Text>
            {donations.length === 0 && <Text style={styles.empty}>No donations yet.</Text>}
            {donations.map((d) => (
                <View key={d.id} style={[styles.card, styles.rowBetween]}>
                    <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle}>{rm(d.amount)}{d.is_anonymous ? ' · anonymous' : ''}</Text>
                        {!!d.message && <Text style={styles.meta}>"{d.message}"</Text>}
                    </View>
                    <Text style={styles.meta}>{formatDate(d.created_at)}</Text>
                </View>
            ))}
        </View>
    );
}

function Stat({ label, value }: { label: string; value: string }) {
    return (
        <View style={styles.stat}>
            <Text style={styles.statValue}>{value}</Text>
            <Text style={styles.statLabel}>{label}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bg },
    content: { padding: 16, paddingBottom: 48 },
    header: { fontSize: 22, fontWeight: '800', color: COLORS.text },
    demo: { fontSize: 11, color: COLORS.amber, fontWeight: '700', marginTop: 2, marginBottom: 10 },
    stats: { flexDirection: 'row', backgroundColor: COLORS.card, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, paddingVertical: 12 },
    stat: { flex: 1, alignItems: 'center' },
    statValue: { fontSize: 14, fontWeight: '800', color: COLORS.text },
    statLabel: { fontSize: 10, color: COLORS.muted, marginTop: 2, textAlign: 'center' },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.card, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, padding: 12, marginTop: 10 },
    switchTitle: { fontSize: 13, fontWeight: '800', color: COLORS.text },
    switchSub: { fontSize: 11, color: COLORS.muted, marginTop: 2 },
    segment: { flexDirection: 'row', backgroundColor: COLORS.card, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, padding: 3, marginTop: 14 },
    segBtn: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
    segBtnOn: { backgroundColor: COLORS.greenLight },
    segText: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
    segTextOn: { color: COLORS.greenDark, fontWeight: '800' },
    section: { fontSize: 14, fontWeight: '800', color: '#334155', marginTop: 16, marginBottom: 8 },
    card: { backgroundColor: COLORS.card, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, padding: 12, marginBottom: 8, gap: 6 },
    rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    inlineRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
    cardTitle: { fontSize: 14, fontWeight: '800', color: COLORS.text },
    cardValue: { fontSize: 13, fontWeight: '800', color: COLORS.greenDark },
    meta: { fontSize: 12, color: COLORS.muted },
    reason: { fontSize: 13, color: '#334155', fontStyle: 'italic' },
    label: { fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 4 },
    input: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 10, fontSize: 14 },
    smallBtn: { backgroundColor: COLORS.green, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 14 },
    smallBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 14, backgroundColor: '#e2e8f0' },
    chipOn: { backgroundColor: COLORS.pink },
    chipText: { fontSize: 12, color: '#334155', fontWeight: '600' },
    chipTextOn: { color: '#fff', fontWeight: '800' },
    checkRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    checkText: { fontSize: 13, color: COLORS.text },
    primaryBtn: { backgroundColor: COLORS.pink, borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginTop: 4 },
    primaryBtnText: { color: '#fff', fontWeight: '800' },
    hint: { fontSize: 11, color: COLORS.muted },
    deleteText: { color: COLORS.red, fontWeight: '700', fontSize: 12 },
    linkText: { color: COLORS.green, fontWeight: '700', fontSize: 13 },
    empty: { fontSize: 13, color: COLORS.muted, marginBottom: 8 },
    badge: { fontSize: 11, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden', textTransform: 'capitalize' },
    badgePending: { backgroundColor: COLORS.amberLight, color: COLORS.amber },
    badgeOk: { backgroundColor: COLORS.greenLight, color: COLORS.greenDark },
    badgeNo: { backgroundColor: COLORS.redLight, color: COLORS.red },
    decBtn: { flex: 1, paddingVertical: 11, borderRadius: 10, alignItems: 'center', marginTop: 8 },
    decText: { color: '#fff', fontWeight: '800' },
    backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'center', padding: 20 },
    modal: { backgroundColor: '#fff', borderRadius: 14, padding: 18 },
    modalTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text },
});
