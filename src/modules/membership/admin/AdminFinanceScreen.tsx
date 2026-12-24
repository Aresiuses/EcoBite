// v1.2 Admin "Finance" tab: subscription prices + festival discounts, refund review,
// Pay Forward Day and stall payouts. All writes go through admin-only RPCs / RLS.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import {
    AdminScroll, Button, C, Card, CardLabel, CaseCard, Checkbox, Chip, ChipRow, Columns, Fact, Field, LoadFailed, LoadingCards, Notice, NothingHere,
    Quote, S, Section, Segments, Sheet, StatRow, SwitchRow, Table, Tag, TagRow, t, useWide,
} from '../../../ui';
import { usePayForwardStatus, usePlanPrices } from '../hooks/useMembership';
import { FestivalPromotion, FinanceSummary, PayoutRow, PlanId, RefundRequestRow } from '../types';
import { formatDate, formatPlainDate, malaysiaToday, payForwardDateChoices, rm } from '../utils';

type FinanceView = 'pricing' | 'refunds' | 'payforward';

const FESTIVAL_PRESETS = ['Chinese New Year', 'Hari Raya Aidilfitri', 'Hari Raya Haji', 'Deepavali', 'Christmas', 'Merdeka'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default function AdminFinanceScreen({ start = 'pricing', onDecided }: { start?: FinanceView; onDecided?: () => void }) {
    const [section, setSection] = useState<FinanceView>(start);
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

    const figures = summary ? (
        <Section title="Subscriptions">
            <Card style={{ paddingVertical: S.sm }}>
                <StatRow label="Active members" value={String(summary.active_subscribers)} />
                <StatRow label="This month" value={rm(summary.subscription_revenue_month)} />
                <StatRow label="All time" value={rm(summary.subscription_revenue_total)} />
                <StatRow label="Refunded" value={rm(summary.refunded_total)} last />
            </Card>
            <Card>
                <SwitchRow
                    label="Require subscription to reserve" hint="Turn off to let every student reserve (e.g. for a demo)."
                    value={summary.require_subscription} onChange={toggleRequire}
                />
            </Card>
        </Section>
    ) : null;

    return (
        <AdminScroll
            refreshing={refreshing}
            onRefresh={() => {
                setRefreshing(true);
                setKey((k) => k + 1);
                setTimeout(() => setRefreshing(false), 600);
            }}
        >
            <Notice icon="flask-outline" tone="warning" title="Demo payments: figures are test data, no real money moves." />
            <Columns side={figures} sideWidth={320}>
                <View style={{ marginBottom: S.xl }}>
                    <Segments<FinanceView>
                        items={[
                            { key: 'pricing', label: 'Pricing' },
                            { key: 'refunds', label: `Refunds${summary?.pending_refunds ? ` (${summary.pending_refunds})` : ''}` },
                            { key: 'payforward', label: 'Pay Forward' },
                        ]}
                        value={section} onChange={setSection}
                    />
                </View>
                {section === 'pricing' && <PricingSection refreshKey={key} />}
                {section === 'refunds' && <RefundsSection refreshKey={key} onChanged={() => { setKey((k) => k + 1); onDecided?.(); }} />}
                {section === 'payforward' && <PayForwardSection refreshKey={key} />}
            </Columns>
        </AdminScroll>
    );
}

// ---------------------------------------------------------------------------------------------
// Pricing: base prices + festival discounts
// ---------------------------------------------------------------------------------------------
function PricingSection({ refreshKey }: { refreshKey: number }) {
    const wide = useWide();
    const [localKey, setLocalKey] = useState(0);
    const { prices } = usePlanPrices(refreshKey + localKey);
    const [draft, setDraft] = useState<Record<string, string>>({});
    const [promos, setPromos] = useState<FestivalPromotion[]>([]);
    const [promosFailed, setPromosFailed] = useState<string | null>(null);
    const [form, setForm] = useState({ name: '', starts: malaysiaToday(), ends: malaysiaToday(), percent: '20', monthly: true, annual: true });
    const [saving, setSaving] = useState(false);

    const loadPromos = useCallback(async () => {
        const { data, error } = await supabase.from('festival_promotions').select('*').order('starts_on', { ascending: false });
        setPromosFailed(error?.message ?? null);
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
            <Section title="Subscription prices">
                <View style={wide ? styles.pair : { gap: S.md }}>
                    {prices.map((p) => (
                        <Card key={p.plan} style={[{ marginBottom: 0, gap: S.md }, wide && { flex: 1 }]}>
                            <View>
                                <Text style={t.strong}>{p.label}</Text>
                                <Text style={t.price}>{rm(p.base_price)}</Text>
                                {p.discount_percent > 0 ? <Text style={t.body}>{rm(p.price)} now ({p.promo_name})</Text> : null}
                            </View>
                            <Field
                                label="New base price" keyboardType="decimal-pad" placeholder={`Now ${Number(p.base_price).toFixed(2)}`}
                                value={draft[p.plan] ?? ''} onChangeText={(v) => setDraft((d) => ({ ...d, [p.plan]: v }))}
                            />
                            <Button label="Save" disabled={!draft[p.plan]} onPress={() => savePrice(p.plan)} />
                        </Card>
                    ))}
                </View>
            </Section>

            <Section title="Festival discounts" count={promosFailed ? undefined : promos.length}>
                {promosFailed ? <LoadFailed what="the discounts" error={promosFailed} /> : promos.length === 0 ? <NothingHere>No festival discounts yet.</NothingHere> : (
                    <Card style={{ paddingVertical: S.xs, marginBottom: 0 }}>
                        {promos.map((p, i) => {
                            const live = p.is_active && today >= p.starts_on && today <= p.ends_on;
                            return (
                                <View key={p.id} style={[styles.promo, wide && styles.promoWide, i > 0 && styles.line]}>
                                    <View style={wide && { flex: 1 }}>
                                        <TagRow style={{ alignItems: 'center' }}>
                                            <Text style={t.strong}>{p.name}, {p.discount_percent}% off</Text>
                                            {live ? <Tag tone="good" label="Live" /> : null}
                                        </TagRow>
                                        <Text style={t.body}>{formatPlainDate(p.starts_on)} – {formatPlainDate(p.ends_on)}</Text>
                                        <Text style={[t.small, { color: C.inkSoft }]}>For {p.applies_to.join(' & ')}</Text>
                                    </View>
                                    <View style={styles.promoActions}>
                                        <View style={{ width: 88 }}><SwitchRow label={p.is_active ? 'On' : 'Off'} value={p.is_active} onChange={(v) => togglePromo(p, v)} /></View>
                                        <Button kind="quietDanger" icon="trash-outline" label="Delete" onPress={() => deletePromo(p)} />
                                    </View>
                                </View>
                            );
                        })}
                    </Card>
                )}
            </Section>

            <Section title="Add a festival discount">
                <Card style={{ gap: S.lg }}>
                    <View style={{ gap: S.sm }}>
                        <Text style={t.strong}>Festival</Text>
                        <ChipRow>
                            {FESTIVAL_PRESETS.map((n) => <Chip key={n} label={n} active={form.name === n} onPress={() => setForm((f) => ({ ...f, name: n }))} />)}
                        </ChipRow>
                        <Field accessibilityLabel="Festival name" placeholder="Or type a name" value={form.name} onChangeText={(v) => setForm((f) => ({ ...f, name: v }))} />
                    </View>
                    <View style={styles.pair}>
                        <View style={{ flex: 1 }}><Field label="Starts" hint="YYYY-MM-DD" value={form.starts} onChangeText={(v) => setForm((f) => ({ ...f, starts: v }))} autoCapitalize="none" /></View>
                        <View style={{ flex: 1 }}><Field label="Ends" hint="YYYY-MM-DD" value={form.ends} onChangeText={(v) => setForm((f) => ({ ...f, ends: v }))} autoCapitalize="none" /></View>
                    </View>
                    <View style={styles.pair}>
                        <View style={{ flex: 1 }}><Field label="Discount %" keyboardType="number-pad" value={form.percent} onChangeText={(v) => setForm((f) => ({ ...f, percent: v }))} /></View>
                        <View style={{ flex: 1 }}>
                            <Checkbox label="Monthly" on={form.monthly} onPress={() => setForm((f) => ({ ...f, monthly: !f.monthly }))} />
                            <Checkbox label="Annual" on={form.annual} onPress={() => setForm((f) => ({ ...f, annual: !f.annual }))} />
                        </View>
                    </View>
                    <Button icon="add" label="Add festival discount" loading={saving} onPress={addPromo} />
                    <Text style={[t.small, { color: C.inkSoft }]}>If two promotions overlap, students get the bigger discount.</Text>
                </Card>
            </Section>
        </View>
    );
}

// ---------------------------------------------------------------------------------------------
// Refunds
// ---------------------------------------------------------------------------------------------
function RefundsSection({ refreshKey, onChanged }: { refreshKey: number; onChanged: () => void }) {
    const [rows, setRows] = useState<RefundRequestRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState<string | null>(null);
    const [target, setTarget] = useState<{ row: RefundRequestRow; decision: 'approved' | 'denied' } | null>(null);
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc('admin_list_refunds');
        if (error) Alert.alert('Could not load refunds', error.message);
        setFailed(error?.message ?? null);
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

    if (loading) return <LoadingCards count={2} />;

    const pending = rows.filter((r) => r.status === 'pending');
    const decided = rows.filter((r) => r.status !== 'pending');
    const name = (r: RefundRequestRow) => r.student_name || r.student_email || 'Student';
    const meals = (r: RefundRequestRow) => `${r.claimed_now} meal${r.claimed_now === 1 ? '' : 's'} collected in this period`;

    return (
        <View>
            <Section title="Waiting for a decision" count={failed ? undefined : pending.length}>
                {failed ? <LoadFailed what="the refunds" error={failed} />
                    : rows.length === 0 ? <NothingHere>No refund requests yet.</NothingHere>
                        : pending.length === 0 ? <NothingHere>No refund requests are waiting.</NothingHere> : null}
                {pending.map((r) => (
                    <CaseCard
                        key={r.id} title={name(r)} tight
                        decision={(
                            <>
                                <Text style={t.price}>{rm(r.amount)}</Text>
                                <TagRow style={{ marginBottom: S.sm }}><Tag tone={r.claimed_now > 0 ? 'danger' : 'good'} label={r.claimed_now > 0 ? 'Not eligible' : 'Eligible'} /></TagRow>
                                <Button icon="checkmark" label="Approve" onPress={() => setTarget({ row: r, decision: 'approved' })} />
                                <Button kind="outlineDanger" icon="close" label="Deny" onPress={() => setTarget({ row: r, decision: 'denied' })} />
                            </>
                        )}
                    >
                        {r.student_name && r.student_email ? <Fact label="Email">{r.student_email}</Fact> : null}
                        <Fact label="Plan">{r.plan === 'annual' ? 'Annual' : 'Monthly'}</Fact>
                        <Fact label="Period">{formatDate(r.starts_at)} – {formatDate(r.ends_at)}</Fact>
                        <Fact label="Asked on">{formatDate(r.created_at)}</Fact>
                        <Fact label="Used"><Text style={t.strong}>{meals(r)}</Text></Fact>
                        {!!r.reason && <Quote from="The student's reason">"{r.reason}"</Quote>}
                        {!!r.admin_note && <Text style={[t.body, { marginTop: S.sm }]}>Note: {r.admin_note}</Text>}
                    </CaseCard>
                ))}
            </Section>

            {decided.length > 0 ? (
                <Section title="Already decided" count={decided.length}>
                    <Table
                        columns={[{ label: 'Student', flex: 4 }, { label: 'Refund', flex: 4 }, { label: 'Reason and note', flex: 5 }, { label: 'Decision', width: 92 }]}
                        rows={decided.map((r) => ({
                            key: r.id,
                            cells: [
                                <Text style={t.strong}>{name(r)}</Text>,
                                <View>
                                    <Text style={t.body}>{rm(r.amount)}, {r.plan}</Text>
                                    <Text style={[t.small, { color: C.inkSoft }]}>{formatDate(r.starts_at)} – {formatDate(r.ends_at)}</Text>
                                    <Text style={[t.small, { color: C.inkSoft }]}>{meals(r)}, {r.claimed_now > 0 ? 'not eligible' : 'eligible'}</Text>
                                </View>,
                                r.reason || r.admin_note ? (
                                    <View>
                                        {!!r.reason && <Text style={t.body}>"{r.reason}"</Text>}
                                        {!!r.admin_note && <Text style={[t.small, { color: C.inkSoft }]}>Note: {r.admin_note}</Text>}
                                    </View>
                                ) : null,
                                <TagRow><Tag tone={r.status === 'approved' ? 'good' : 'danger'} label={r.status === 'approved' ? 'Approved' : 'Denied'} /></TagRow>,
                            ],
                        }))}
                    />
                </Section>
            ) : null}

            <Sheet visible={!!target} onClose={() => setTarget(null)}>
                <View style={{ gap: S.lg }}>
                    <View>
                        <Text style={t.title} accessibilityRole="header">{target?.decision === 'approved' ? 'Approve refund' : 'Deny refund'}</Text>
                        <Text style={t.body}>{target ? `${rm(target.row.amount)} to ${target.row.student_email ?? 'student'}` : ''}</Text>
                    </View>
                    <Field label="Note to the student (optional)" value={note} onChangeText={setNote} multiline />
                    <View style={{ gap: S.sm }}>
                        <Button kind={target?.decision === 'approved' ? 'main' : 'danger'} label="Confirm" loading={busy} onPress={decide} />
                        <Button kind="outline" label="Cancel" disabled={busy} onPress={() => setTarget(null)} />
                    </View>
                </View>
            </Sheet>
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
    const [failed, setFailed] = useState<string | null>(null);
    const [donationsFailed, setDonationsFailed] = useState<string | null>(null);
    const [donations, setDonations] = useState<{ id: string; amount: number; message: string | null; is_anonymous: boolean; created_at: string }[]>([]);

    const load = useCallback(async () => {
        const [p, d] = await Promise.all([
            supabase.rpc('admin_payforward_payouts'),
            supabase.from('payforward_donations').select('id, amount, message, is_anonymous, created_at').order('created_at', { ascending: false }).limit(15),
        ]);
        if (p.error) console.warn('[finance] payouts failed:', p.error.message);
        setFailed(p.error?.message ?? null);
        setDonationsFailed(d.error?.message ?? null);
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
            <Section title="Owed to stalls" count={failed ? undefined : payouts.length}>
                {failed ? <LoadFailed what="what is owed" error={failed} /> : payouts.length === 0 ? <NothingHere>Nothing owed right now.</NothingHere> : (
                    <Table
                        columns={[{ label: 'Stall', flex: 4 }, { label: 'Pay Forward', flex: 4 }, { label: 'Owed', flex: 2 }, { label: '', width: 132, end: true }]}
                        rows={payouts.map((p) => ({
                            key: p.vendor_id,
                            cells: [
                                <Text style={t.strong}>{p.stall_name ?? 'Stall'}</Text>,
                                <Text style={t.body}>{p.meals} meal{p.meals === 1 ? '' : 's'} collected under Pay Forward</Text>,
                                <Text style={t.button}>{rm(p.owed)}</Text>,
                                <Button label="Mark paid" onPress={() => settle(p)} />,
                            ],
                        }))}
                    />
                )}
            </Section>

            <Card>
                <CardLabel icon="heart-outline" label="Pay Forward pool" />
                <StatRow label="Pool balance" value={rm(status?.balance)} />
                <StatRow label="Donated this month" value={rm(status?.donated_this_month)} />
                <StatRow label="Meals covered this month" value={String(status?.meals_covered_this_month ?? 0)} last />
            </Card>

            <Section title="Pay Forward Day this month" style={{ marginTop: S.md }}>
                <Card style={{ gap: S.md }}>
                    <TagRow style={{ alignItems: 'center' }}>
                        <Text style={t.price}>{status ? formatPlainDate(status.promo_date) : '—'}</Text>
                        <Tag label={status?.is_override ? 'Changed by admin' : 'Default: last day'} />
                    </TagRow>
                    <Text style={t.body}>
                        You can move it to another day in the last 7 days of this month. Next month goes back to the last day automatically.
                    </Text>
                    {choices.length > 0
                        ? <ChipRow>{choices.map((d) => <Chip key={d} label={formatPlainDate(d)} active={status?.promo_date === d} onPress={() => setDate(d)} />)}</ChipRow>
                        : <Text style={t.body}>The last week of this month has already passed.</Text>}
                    {status?.is_override ? <Button kind="quiet" style={{ alignSelf: 'flex-start' }} label="Reset to default (last day of the month)" onPress={() => setDate(null)} /> : null}
                </Card>
            </Section>

            <Section title="Recent donations">
                {donationsFailed ? <LoadFailed what="the donations" error={donationsFailed} /> : donations.length === 0 ? <NothingHere>No donations yet.</NothingHere> : (
                    <Table
                        columns={[{ label: 'Amount', width: 110 }, { label: 'Message', flex: 1 }, { label: 'Date', width: 110 }]}
                        rows={donations.map((d) => ({
                            key: d.id,
                            cells: [
                                <Text style={t.strong}>{rm(d.amount)}</Text>,
                                d.message || d.is_anonymous ? (
                                    <View>
                                        {!!d.message && <Text style={t.body}>"{d.message}"</Text>}
                                        {d.is_anonymous ? <Text style={[t.small, { color: C.inkSoft }]}>Anonymous</Text> : null}
                                    </View>
                                ) : null,
                                <Text style={[t.small, { color: C.inkSoft }]}>{formatDate(d.created_at)}</Text>,
                            ],
                        }))}
                    />
                )}
            </Section>
        </View>
    );
}

const styles = StyleSheet.create({
    pair: { flexDirection: 'row', gap: S.md },
    promo: { paddingVertical: S.md, gap: S.xs },
    promoWide: { flexDirection: 'row', alignItems: 'center', gap: S.lg },
    promoActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: S.lg },
    line: { borderTopWidth: 1, borderTopColor: C.line },
});
