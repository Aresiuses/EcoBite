// v1.2: Student subscription (RM1/month or RM10/year, festival discounts) + zero-meal refunds.
import React, { useState } from 'react';
import {
    View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, RefreshControl,
    Modal, TextInput, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import DemoCheckoutModal from '../components/DemoCheckoutModal';
import { useMembership, usePlanPrices } from '../hooks/useMembership';
import { DemoMethod, MySubscription, PlanPrice } from '../types';
import { COLORS, formatDate, rm } from '../utils';

interface Props {
    refreshKey: number;
    onChanged: () => void; // tell the navigator (e.g. Feed gate) that membership changed
}

export default function PlanScreen({ refreshKey, onChanged }: Props) {
    const [localKey, setLocalKey] = useState(0);
    const { membership, loading, error, reload } = useMembership(refreshKey + localKey);
    const { prices, reload: reloadPrices } = usePlanPrices(refreshKey + localKey);
    const [checkoutPlan, setCheckoutPlan] = useState<PlanPrice | null>(null);
    const [refundTarget, setRefundTarget] = useState<MySubscription | null>(null);
    const [refundReason, setRefundReason] = useState('');
    const [submittingRefund, setSubmittingRefund] = useState(false);
    const [refreshing, setRefreshing] = useState(false);

    function refresh() {
        setLocalKey((k) => k + 1);
    }

    async function pay(method: DemoMethod): Promise<string | null> {
        if (!checkoutPlan) return 'No plan selected.';
        const { data, error: e } = await supabase.rpc('purchase_subscription', {
            p_plan: checkoutPlan.plan,
            p_method: method,
            p_agreed: true,
        });
        if (e) return e.message;
        const res = data as { amount: number; reference: string; starts_at: string; ends_at: string };
        setCheckoutPlan(null);
        refresh();
        onChanged();
        Alert.alert(
            'Subscribed! 🎉',
            `${rm(res.amount)} paid (demo). Ref ${res.reference}\nValid ${formatDate(res.starts_at)} – ${formatDate(res.ends_at)}.\n\nYou can now reserve surplus food.`
        );
        return null;
    }

    async function submitRefund() {
        if (!refundTarget) return;
        if (refundReason.trim().length < 5) {
            Alert.alert('Add a reason', 'Tell us briefly why you could not collect any food.');
            return;
        }
        setSubmittingRefund(true);
        const { error: e } = await supabase.rpc('request_subscription_refund', {
            p_subscription_id: refundTarget.id,
            p_reason: refundReason.trim(),
        });
        setSubmittingRefund(false);
        if (e) {
            Alert.alert('Could not request refund', e.message);
            return;
        }
        setRefundTarget(null);
        setRefundReason('');
        refresh();
        Alert.alert('Refund requested', 'An EcoBite admin will check your pickup history and reply here.');
    }

    if (loading && !membership) {
        return <ActivityIndicator style={{ marginTop: 40 }} color={COLORS.green} />;
    }

    const active = !!membership?.active;
    const subs = membership?.subscriptions ?? [];

    return (
        <ScrollView
            style={styles.container}
            contentContainerStyle={styles.content}
            refreshControl={
                <RefreshControl
                    refreshing={refreshing}
                    onRefresh={async () => {
                        setRefreshing(true);
                        await Promise.all([reload(), reloadPrices()]);
                        setRefreshing(false);
                    }}
                />
            }
        >
            {!!error && <Text style={styles.error}>Could not load your plan: {error}</Text>}

            {/* Status */}
            <View style={[styles.status, active ? styles.statusOn : styles.statusOff]}>
                <Ionicons name={active ? 'checkmark-circle' : 'lock-closed'} size={26} color={active ? COLORS.green : COLORS.amber} />
                <View style={{ flex: 1 }}>
                    <Text style={styles.statusTitle}>{active ? 'EcoBite member' : 'Not subscribed'}</Text>
                    <Text style={styles.statusSub}>
                        {active
                            ? `Active until ${formatDate(membership?.active_until)}. You can reserve surplus food.`
                            : membership?.require_subscription === false
                                ? 'Subscriptions are optional right now, but supporting EcoBite keeps it running.'
                                : 'Subscribe to reserve surplus food. Browsing the Feed is always free.'}
                    </Text>
                </View>
            </View>

            {/* Plans */}
            <Text style={styles.section}>{active ? 'Extend your membership' : 'Choose a plan'}</Text>
            {prices.map((p) => {
                const discounted = p.discount_percent > 0;
                const perMonth = p.price / p.months;
                return (
                    <View key={p.plan} style={[styles.plan, p.plan === 'annual' && styles.planBest]}>
                        {p.plan === 'annual' && <Text style={styles.bestTag}>BEST VALUE</Text>}
                        <View style={{ flex: 1 }}>
                            <Text style={styles.planName}>{p.label}</Text>
                            <View style={styles.priceRow}>
                                <Text style={styles.price}>{rm(p.price)}</Text>
                                {discounted && <Text style={styles.oldPrice}>{rm(p.base_price)}</Text>}
                                <Text style={styles.per}>/ {p.months === 1 ? 'month' : `${p.months} months`}</Text>
                            </View>
                            {discounted ? (
                                <Text style={styles.promo}>
                                    🎉 {p.promo_name}: {p.discount_percent}% off until {formatDate(p.promo_ends_on)}
                                </Text>
                            ) : p.months > 1 ? (
                                <Text style={styles.planNote}>Works out to {rm(perMonth)} a month</Text>
                            ) : null}
                        </View>
                        <TouchableOpacity style={styles.buyBtn} onPress={() => setCheckoutPlan(p)}>
                            <Text style={styles.buyText}>{active ? 'Extend' : 'Subscribe'}</Text>
                        </TouchableOpacity>
                    </View>
                );
            })}
            <Text style={styles.hint}>
                Your fee keeps EcoBite running and funds reward vouchers. No auto-renewal. If you can't collect a single
                meal in a whole subscription period, you can apply for a refund.
            </Text>

            {/* History */}
            <Text style={styles.section}>History</Text>
            {subs.length === 0 ? (
                <Text style={styles.empty}>No subscriptions yet.</Text>
            ) : (
                subs.map((s) => {
                    const now = Date.now();
                    const current = new Date(s.starts_at).getTime() <= now && new Date(s.ends_at).getTime() > now;
                    const upcoming = new Date(s.starts_at).getTime() > now;
                    return (
                        <View key={s.id} style={styles.sub}>
                            <View style={styles.subTop}>
                                <Text style={styles.subTitle}>
                                    {s.plan === 'annual' ? 'Annual' : 'Monthly'} · {rm(s.price_paid)}
                                    {s.promo_name ? ` (${s.promo_name})` : ''}
                                </Text>
                                <Text style={[styles.badge, badgeStyle(s, current, upcoming)]}>
                                    {s.status === 'refunded' ? 'Refunded' : current ? 'Active' : upcoming ? 'Upcoming' : 'Ended'}
                                </Text>
                            </View>
                            <Text style={styles.subMeta}>
                                {formatDate(s.starts_at)} – {formatDate(s.ends_at)} · {s.claimed_count} meal
                                {s.claimed_count === 1 ? '' : 's'} collected
                            </Text>
                            {!!s.payment_reference && <Text style={styles.subRef}>Ref {s.payment_reference}</Text>}

                            {s.refund_status ? (
                                <Text style={[styles.refundStatus, s.refund_status === 'denied' && { color: COLORS.red }]}>
                                    Refund {s.refund_status === 'pending' ? 'requested · under review' : s.refund_status}
                                    {s.refund_note ? ` · "${s.refund_note}"` : ''}
                                </Text>
                            ) : s.refund_eligible ? (
                                <TouchableOpacity style={styles.refundBtn} onPress={() => setRefundTarget(s)}>
                                    <Text style={styles.refundBtnText}>Request refund (no meals collected)</Text>
                                </TouchableOpacity>
                            ) : null}
                        </View>
                    );
                })
            )}

            <DemoCheckoutModal
                visible={!!checkoutPlan}
                title={`EcoBite ${checkoutPlan?.label ?? ''} plan`}
                subtitle={checkoutPlan && checkoutPlan.discount_percent > 0
                    ? `${checkoutPlan.promo_name}: ${checkoutPlan.discount_percent}% off`
                    : undefined}
                amount={checkoutPlan?.price ?? 0}
                requireAgreement
                onPay={pay}
                onClose={() => setCheckoutPlan(null)}
            />

            {/* Refund request */}
            <Modal visible={!!refundTarget} transparent animationType="fade" onRequestClose={() => setRefundTarget(null)}>
                <View style={styles.backdrop}>
                    <View style={styles.modal}>
                        <Text style={styles.modalTitle}>Request a refund</Text>
                        <Text style={styles.modalSub}>
                            {refundTarget ? `${rm(refundTarget.price_paid)} · ${formatDate(refundTarget.starts_at)} – ${formatDate(refundTarget.ends_at)}` : ''}
                        </Text>
                        <TextInput
                            style={styles.input}
                            placeholder="Why couldn't you collect any food? (e.g. food sold out before my classes ended)"
                            value={refundReason}
                            onChangeText={setRefundReason}
                            multiline
                            maxLength={500}
                        />
                        <View style={styles.modalRow}>
                            <TouchableOpacity style={styles.cancel} onPress={() => setRefundTarget(null)} disabled={submittingRefund}>
                                <Text style={styles.cancelText}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.submit} onPress={submitRefund} disabled={submittingRefund}>
                                {submittingRefund ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>Submit</Text>}
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </ScrollView>
    );
}

function badgeStyle(s: MySubscription, current: boolean, upcoming: boolean) {
    if (s.status === 'refunded') return { backgroundColor: COLORS.amberLight, color: COLORS.amber };
    if (current) return { backgroundColor: COLORS.greenLight, color: COLORS.greenDark };
    if (upcoming) return { backgroundColor: '#dbeafe', color: '#1d4ed8' };
    return { backgroundColor: '#f1f5f9', color: COLORS.muted };
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bg },
    content: { padding: 16, paddingBottom: 40 },
    error: { color: COLORS.red, fontSize: 12, marginBottom: 8 },
    status: { flexDirection: 'row', gap: 12, alignItems: 'center', borderRadius: 14, padding: 14, borderWidth: 1 },
    statusOn: { backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' },
    statusOff: { backgroundColor: '#fffbeb', borderColor: '#fde68a' },
    statusTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
    statusSub: { fontSize: 12, color: '#334155', marginTop: 2 },
    section: { fontSize: 14, fontWeight: '800', color: '#334155', marginTop: 18, marginBottom: 8 },
    plan: {
        flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: COLORS.card, borderRadius: 14,
        borderWidth: 1, borderColor: COLORS.border, padding: 14, marginBottom: 10,
    },
    planBest: { borderColor: COLORS.green, borderWidth: 2 },
    bestTag: {
        position: 'absolute', top: -9, right: 12, backgroundColor: COLORS.green, color: '#fff', fontSize: 10,
        fontWeight: '800', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden',
    },
    planName: { fontSize: 15, fontWeight: '800', color: COLORS.text },
    priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 2 },
    price: { fontSize: 22, fontWeight: '800', color: COLORS.greenDark },
    oldPrice: { fontSize: 14, color: COLORS.muted, textDecorationLine: 'line-through' },
    per: { fontSize: 12, color: COLORS.muted },
    promo: { fontSize: 12, color: COLORS.pink, fontWeight: '700', marginTop: 2 },
    planNote: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
    buyBtn: { backgroundColor: COLORS.green, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14 },
    buyText: { color: '#fff', fontWeight: '800' },
    hint: { fontSize: 11, color: COLORS.muted, lineHeight: 16 },
    empty: { fontSize: 13, color: COLORS.muted },
    sub: { backgroundColor: COLORS.card, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, padding: 12, marginBottom: 8 },
    subTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    subTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: COLORS.text },
    badge: { fontSize: 11, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
    subMeta: { fontSize: 12, color: COLORS.muted, marginTop: 4 },
    subRef: { fontSize: 11, color: COLORS.muted, marginTop: 2, fontFamily: 'monospace' },
    refundStatus: { fontSize: 12, color: COLORS.amber, fontWeight: '700', marginTop: 6 },
    refundBtn: { alignSelf: 'flex-start', borderWidth: 1, borderColor: COLORS.amber, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 10, marginTop: 8 },
    refundBtnText: { color: COLORS.amber, fontWeight: '700', fontSize: 12 },
    backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'center', padding: 20 },
    modal: { backgroundColor: '#fff', borderRadius: 14, padding: 18 },
    modalTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text },
    modalSub: { fontSize: 12, color: COLORS.muted, marginTop: 2, marginBottom: 10 },
    input: { minHeight: 90, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, padding: 10, textAlignVertical: 'top' },
    modalRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
    cancel: { flex: 1, padding: 12, borderRadius: 10, backgroundColor: '#f1f5f9', alignItems: 'center' },
    cancelText: { color: '#475569', fontWeight: '700' },
    submit: { flex: 1, padding: 12, borderRadius: 10, backgroundColor: COLORS.amber, alignItems: 'center' },
    submitText: { color: '#fff', fontWeight: '800' },
});
