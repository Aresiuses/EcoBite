// v1.2: Student subscription (RM 1.00/month or RM 10.00/year, festival discounts) + zero-meal refunds.
import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Alert, RefreshControl } from 'react-native';
import { supabase } from '../../../lib/supabase';
import DemoCheckoutModal from '../components/DemoCheckoutModal';
import { useMembership, usePlanPrices } from '../hooks/useMembership';
import { DemoMethod, MySubscription, PlanPrice } from '../types';
import { formatDate, rm } from '../utils';
import type { ReserveBlock } from '../../tapau/reserveBlock';
import { Button, C, Card, CardLabel, EmptyState, Field, IconLine, LoadingCards, Notice, S, Sheet, Tag, Tone, page, t } from '../../../ui';

interface Props {
    refreshKey: number;
    block: ReserveBlock | null;
    onChanged: () => void; // tell the navigator (e.g. Feed gate) that membership changed
}

export default function PlanScreen({ refreshKey, block, onChanged }: Props) {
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
            `${rm(res.amount)} paid (demo). Ref ${res.reference}\nValid ${formatDate(res.starts_at)} – ${formatDate(res.ends_at)}.\n\n${block ? `${block.title}.` : 'You can now reserve surplus food.'}`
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
        return <View style={styles.content}><LoadingCards /></View>;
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
            {error ? <Notice icon="alert-circle-outline" tone="danger" title={`Could not load your plan: ${error}`} /> : null}

            {/* Status */}
            {active ? (
                <Card>
                    <CardLabel icon="checkmark-circle" label="EcoBite member" right={<Tag label="Active" tone="good" />} />
                    <Text style={t.title}>Active until {formatDate(membership?.active_until)}</Text>
                    {block ? null : <Text style={t.body}>You can reserve surplus food.</Text>}
                </Card>
            ) : (
                <Notice
                    icon="lock-closed" tone={membership?.require_subscription === false ? 'plain' : 'warning'} title="Not subscribed"
                    text={membership?.require_subscription === false
                        ? 'Subscriptions are optional right now, but supporting EcoBite keeps it running.'
                        : 'Subscribe to reserve surplus food. Browsing the Feed is always free.'}
                />
            )}
            {block ? <Notice icon="lock-closed" tone="danger" title={block.title} text={block.text} /> : null}

            {/* Plans, next to each other so they are easy to compare */}
            <Text style={styles.section} accessibilityRole="header">{active ? 'Extend your membership' : 'Choose a plan'}</Text>
            {prices.length > 0 ? (
                <Card style={styles.plans}>
                    {prices.map((p, i) => {
                        const discounted = p.discount_percent > 0;
                        const best = p.plan === 'annual';
                        return (
                            <View key={p.plan} style={[styles.plan, i > 0 && styles.divided]}>
                                <Text style={t.strong}>{p.label}</Text>
                                <Text style={t.price}>{rm(p.price)}</Text>
                                {discounted ? <Text style={[t.body, styles.oldPrice]}>{rm(p.base_price)}</Text> : null}
                                <Text style={t.body}>/ {p.months === 1 ? 'month' : `${p.months} months`}</Text>
                                {best ? <View style={{ alignItems: 'flex-start' }}><Tag label="Best value" tone="good" /></View> : null}
                                {discounted ? (
                                    <Text style={t.small}>{p.promo_name}: {p.discount_percent}% off until {formatDate(p.promo_ends_on)}</Text>
                                ) : p.months > 1 ? (
                                    <Text style={t.small}>Works out to {rm(p.price / p.months)} a month</Text>
                                ) : null}
                                <View style={{ flex: 1 }} />
                                <Button
                                    kind={best ? 'main' : 'outline'} style={styles.buy}
                                    label={active ? 'Extend' : 'Subscribe'} onPress={() => setCheckoutPlan(p)}
                                />
                            </View>
                        );
                    })}
                </Card>
            ) : null}
            <Text style={[t.small, { color: C.inkSoft }]}>
                Your fee keeps EcoBite running and funds reward vouchers. No auto-renewal. If you can't collect a single
                meal in a whole subscription period, you can apply for a refund.
            </Text>

            {/* History */}
            <Text style={styles.section} accessibilityRole="header">History</Text>
            {subs.length === 0 ? <EmptyState title="No subscriptions yet." /> : (
                subs.map((s) => {
                    const state = subState(s);
                    return (
                        <Card key={s.id}>
                            <View style={styles.subTop}>
                                <Text style={[t.title, { flex: 1 }]}>{s.plan === 'annual' ? 'Annual' : 'Monthly'}, {rm(s.price_paid)}</Text>
                                <Tag label={state.label} tone={state.tone} />
                            </View>
                            {s.promo_name ? <Text style={t.body}>{s.promo_name}</Text> : null}
                            <Text style={t.body}>{formatDate(s.starts_at)} – {formatDate(s.ends_at)}</Text>
                            <Text style={t.body}>{s.claimed_count} meal{s.claimed_count === 1 ? '' : 's'} collected</Text>
                            {s.payment_reference ? <Text style={[t.small, { color: C.inkSoft }]}>Ref <Text style={[t.code, styles.ref]}>{s.payment_reference}</Text></Text> : null}

                            {s.refund_status ? (
                                <View style={{ marginTop: S.sm }}>
                                    <IconLine icon="cash-outline" color={s.refund_status === 'denied' ? C.cili : s.refund_status === 'pending' ? C.kunyitText : C.ink}>
                                        Refund {s.refund_status === 'pending' ? 'requested, under review' : s.refund_status}
                                    </IconLine>
                                    {s.refund_note ? <Text style={t.body}>"{s.refund_note}"</Text> : null}
                                </View>
                            ) : s.refund_eligible ? (
                                <Button
                                    style={{ marginTop: S.md }} kind="outline" label="Request refund (no meals collected)"
                                    onPress={() => setRefundTarget(s)}
                                />
                            ) : null}
                        </Card>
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
            <Sheet visible={!!refundTarget} onClose={() => setRefundTarget(null)}>
                <Text style={t.title} accessibilityRole="header">Request a refund</Text>
                {refundTarget ? (
                    <Text style={[t.body, { marginBottom: S.lg }]}>
                        {rm(refundTarget.price_paid)}, {formatDate(refundTarget.starts_at)} – {formatDate(refundTarget.ends_at)}
                    </Text>
                ) : null}
                <Field
                    label="Why couldn't you collect any food?"
                    placeholder="e.g. food sold out before my classes ended"
                    value={refundReason}
                    onChangeText={setRefundReason}
                    multiline
                    maxLength={500}
                />
                <View style={styles.modalRow}>
                    <Button style={{ flex: 1 }} kind="outline" label="Cancel" onPress={() => setRefundTarget(null)} disabled={submittingRefund} />
                    <Button style={{ flex: 1 }} label="Submit" onPress={submitRefund} loading={submittingRefund} />
                </View>
            </Sheet>
        </ScrollView>
    );
}

function subState(s: MySubscription): { label: string; tone: Tone } {
    const now = Date.now();
    if (s.status === 'refunded') return { label: 'Refunded', tone: 'warning' };
    if (new Date(s.starts_at).getTime() > now) return { label: 'Upcoming', tone: 'neutral' };
    return new Date(s.ends_at).getTime() > now ? { label: 'Active', tone: 'good' } : { label: 'Ended', tone: 'neutral' };
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: C.ground },
    content: { ...page, padding: S.lg, paddingBottom: S.xxl },
    section: { ...StyleSheet.flatten(t.title), marginTop: S.md, marginBottom: S.sm },
    plans: { flexDirection: 'row', paddingHorizontal: 0 },
    plan: { flex: 1, minWidth: 0, gap: S.xs, paddingHorizontal: S.md },
    divided: { borderLeftWidth: 1, borderLeftColor: C.line },
    oldPrice: { color: C.inkSoft, textDecorationLine: 'line-through' },
    buy: { marginTop: S.md, paddingHorizontal: S.sm },
    subTop: { flexDirection: 'row', alignItems: 'flex-start', gap: S.sm },
    ref: { fontSize: t.small.fontSize, lineHeight: t.small.lineHeight },
    modalRow: { flexDirection: 'row', gap: S.sm, marginTop: S.lg },
});
