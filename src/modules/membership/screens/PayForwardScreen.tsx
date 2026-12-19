// v1.2: Pay Forward. Donations go into one pool; on Pay Forward Day every paid meal reserved
// is covered by the pool (the stall is still paid) until the money runs out.
import React, { useCallback, useEffect, useState } from 'react';
import {
    View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, RefreshControl, TextInput, Switch,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import DemoCheckoutModal from '../components/DemoCheckoutModal';
import { usePayForwardStatus } from '../hooks/useMembership';
import { DemoMethod } from '../types';
import { COLORS, daysUntil, formatDate, formatPlainDate, rm } from '../utils';

const AMOUNTS = [1, 2, 5, 10];

interface Donation {
    id: string;
    amount: number;
    message: string | null;
    is_anonymous: boolean;
    created_at: string;
}

interface Props {
    refreshKey: number;
}

export default function PayForwardScreen({ refreshKey }: Props) {
    const [localKey, setLocalKey] = useState(0);
    const { status, reload } = usePayForwardStatus(refreshKey + localKey);
    const [amount, setAmount] = useState<number>(2);
    const [custom, setCustom] = useState('');
    const [message, setMessage] = useState('');
    const [anonymous, setAnonymous] = useState(false);
    const [checkoutOpen, setCheckoutOpen] = useState(false);
    const [mine, setMine] = useState<Donation[]>([]);
    const [refreshing, setRefreshing] = useState(false);

    const loadMine = useCallback(async () => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const { data, error } = await supabase
            .from('payforward_donations')
            .select('id, amount, message, is_anonymous, created_at')
            .eq('donor_id', user.id)
            .order('created_at', { ascending: false })
            .limit(20);
        if (error) console.warn('[membership] load donations failed:', error.message);
        setMine(((data ?? []) as Donation[]).map((d) => ({ ...d, amount: Number(d.amount) })));
    }, []);

    useEffect(() => {
        loadMine();
    }, [loadMine, refreshKey, localKey]);

    const chosen = custom.trim() ? Number(custom) : amount;
    const validAmount = Number.isFinite(chosen) && chosen >= 1 && chosen <= 500;

    async function pay(method: DemoMethod): Promise<string | null> {
        const { data, error } = await supabase.rpc('donate_pay_forward', {
            p_amount: chosen,
            p_method: method,
            p_message: message.trim() || null,
            p_anonymous: anonymous,
        });
        if (error) return error.message;
        const res = data as { amount: number; reference: string; balance: number };
        setCheckoutOpen(false);
        setCustom('');
        setMessage('');
        setLocalKey((k) => k + 1);
        Alert.alert('Thank you! 💚', `${rm(res.amount)} added to the Pay Forward pool (demo). Ref ${res.reference}\nPool now: ${rm(res.balance)}`);
        return null;
    }

    const days = status ? daysUntil(status.promo_date) : null;
    const mealsAtRm2 = status ? Math.floor(status.balance / 2) : 0;

    return (
        <ScrollView
            style={styles.container}
            contentContainerStyle={styles.content}
            refreshControl={
                <RefreshControl
                    refreshing={refreshing}
                    onRefresh={async () => {
                        setRefreshing(true);
                        await Promise.all([reload(), loadMine()]);
                        setRefreshing(false);
                    }}
                />
            }
        >
            {/* Pool */}
            <View style={styles.pool}>
                <Text style={styles.poolLabel}>PAY FORWARD POOL</Text>
                <Text style={styles.poolValue}>{rm(status?.balance)}</Text>
                <Text style={styles.poolSub}>≈ {mealsAtRm2} meal{mealsAtRm2 === 1 ? '' : 's'} at RM2 ready to be covered</Text>
                {status && (
                    <View style={styles.dayBox}>
                        <Ionicons name="calendar" size={16} color="#fff" />
                        <Text style={styles.dayText}>
                            {status.is_promo_day
                                ? 'Pay Forward Day is TODAY! Paid meals you reserve are covered while the pool lasts.'
                                : `Next Pay Forward Day: ${formatPlainDate(status.promo_date)}${days !== null ? ` (in ${days} day${days === 1 ? '' : 's'})` : ''}`}
                        </Text>
                    </View>
                )}
            </View>

            {status && (
                <View style={styles.stats}>
                    <Stat label="Donated this month" value={rm(status.donated_this_month)} />
                    <Stat label="Donors" value={String(status.donors_this_month)} />
                    <Stat label="Meals covered" value={String(status.meals_covered_this_month)} />
                </View>
            )}

            {/* Donate */}
            <Text style={styles.section}>Donate</Text>
            <View style={styles.amounts}>
                {AMOUNTS.map((a) => {
                    const on = !custom.trim() && amount === a;
                    return (
                        <TouchableOpacity key={a} style={[styles.amount, on && styles.amountOn]} onPress={() => { setAmount(a); setCustom(''); }}>
                            <Text style={[styles.amountText, on && styles.amountTextOn]}>RM{a}</Text>
                        </TouchableOpacity>
                    );
                })}
            </View>
            <TextInput
                style={styles.input}
                placeholder="Other amount (RM1 – RM500)"
                keyboardType="decimal-pad"
                value={custom}
                onChangeText={setCustom}
            />
            <TextInput
                style={[styles.input, { marginTop: 8 }]}
                placeholder="Message for students (optional)"
                value={message}
                onChangeText={setMessage}
                maxLength={200}
            />
            <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Donate anonymously</Text>
                <Switch value={anonymous} onValueChange={setAnonymous} trackColor={{ true: COLORS.green, false: COLORS.border }} />
            </View>
            <TouchableOpacity
                style={[styles.donateBtn, !validAmount && { opacity: 0.5 }]}
                disabled={!validAmount}
                onPress={() => setCheckoutOpen(true)}
            >
                <Text style={styles.donateText}>💚 Pay Forward {validAmount ? rm(chosen) : ''}</Text>
            </TouchableOpacity>

            {/* How it works */}
            <Text style={styles.section}>How it works</Text>
            <View style={styles.how}>
                <HowRow n="1" text="Anyone can donate any time. Every ringgit goes into one shared pool." />
                <HowRow n="2" text="Pay Forward Day is the last day of each month (EcoBite may move it to another day in the last week)." />
                <HowRow n="3" text="That day, every paid meal reserved is covered by the pool, first come first served, until the money runs out." />
                <HowRow n="4" text="Stalls are still paid in full from the pool, so surplus food stays worth listing." />
            </View>

            {/* My donations */}
            {mine.length > 0 && (
                <>
                    <Text style={styles.section}>My donations · {rm(status?.my_total_donated)} total</Text>
                    {mine.map((d) => (
                        <View key={d.id} style={styles.row}>
                            <Ionicons name="heart" size={16} color={COLORS.pink} />
                            <View style={{ flex: 1 }}>
                                <Text style={styles.rowTitle}>{rm(d.amount)}{d.is_anonymous ? ' · anonymous' : ''}</Text>
                                {!!d.message && <Text style={styles.rowSub}>"{d.message}"</Text>}
                            </View>
                            <Text style={styles.rowDate}>{formatDate(d.created_at)}</Text>
                        </View>
                    ))}
                </>
            )}

            <Text style={styles.note}>Donations are voluntary and not refundable. Demo payments: no real money moves.</Text>

            <DemoCheckoutModal
                visible={checkoutOpen}
                title="Pay Forward donation"
                subtitle={anonymous ? 'Anonymous' : undefined}
                amount={validAmount ? chosen : 0}
                onPay={pay}
                onClose={() => setCheckoutOpen(false)}
            />
        </ScrollView>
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

function HowRow({ n, text }: { n: string; text: string }) {
    return (
        <View style={styles.howRow}>
            <View style={styles.howNum}><Text style={styles.howNumText}>{n}</Text></View>
            <Text style={styles.howText}>{text}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bg },
    content: { padding: 16, paddingBottom: 40 },
    pool: { backgroundColor: COLORS.pink, borderRadius: 16, padding: 16 },
    poolLabel: { color: '#fce7f3', fontSize: 11, fontWeight: '800', letterSpacing: 1 },
    poolValue: { color: '#fff', fontSize: 32, fontWeight: '800', marginTop: 2 },
    poolSub: { color: '#fce7f3', fontSize: 12 },
    dayBox: {
        flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, backgroundColor: 'rgba(255,255,255,0.18)',
        borderRadius: 10, padding: 10,
    },
    dayText: { flex: 1, color: '#fff', fontSize: 13, fontWeight: '700' },
    stats: {
        flexDirection: 'row', backgroundColor: COLORS.card, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border,
        paddingVertical: 12, marginTop: 12,
    },
    stat: { flex: 1, alignItems: 'center' },
    statValue: { fontSize: 16, fontWeight: '800', color: COLORS.text },
    statLabel: { fontSize: 10, color: COLORS.muted, marginTop: 2, textAlign: 'center' },
    section: { fontSize: 14, fontWeight: '800', color: '#334155', marginTop: 18, marginBottom: 8 },
    amounts: { flexDirection: 'row', gap: 8, marginBottom: 8 },
    amount: { flex: 1, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card, alignItems: 'center' },
    amountOn: { borderColor: COLORS.pink, backgroundColor: COLORS.pinkLight },
    amountText: { fontWeight: '800', color: COLORS.text },
    amountTextOn: { color: COLORS.pink },
    input: { backgroundColor: COLORS.card, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, padding: 12, fontSize: 14 },
    switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
    switchLabel: { fontSize: 13, color: '#334155', fontWeight: '600' },
    donateBtn: { backgroundColor: COLORS.pink, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 10 },
    donateText: { color: '#fff', fontWeight: '800', fontSize: 15 },
    how: { backgroundColor: COLORS.card, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, padding: 12, gap: 10 },
    howRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
    howNum: { width: 22, height: 22, borderRadius: 11, backgroundColor: COLORS.pinkLight, alignItems: 'center', justifyContent: 'center' },
    howNumText: { color: COLORS.pink, fontWeight: '800', fontSize: 12 },
    howText: { flex: 1, fontSize: 13, color: '#334155', lineHeight: 18 },
    row: {
        flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.card, borderRadius: 10,
        borderWidth: 1, borderColor: COLORS.border, padding: 10, marginBottom: 6,
    },
    rowTitle: { fontSize: 14, fontWeight: '700', color: COLORS.text },
    rowSub: { fontSize: 12, color: COLORS.muted },
    rowDate: { fontSize: 11, color: COLORS.muted },
    note: { fontSize: 11, color: COLORS.muted, marginTop: 14 },
});
