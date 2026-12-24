// v1.2: Pay Forward. Donations go into one pool; on Pay Forward Day every paid meal reserved
// is covered by the pool (the stall is still paid) until the money runs out.
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Alert, RefreshControl } from 'react-native';
import { supabase } from '../../../lib/supabase';
import DemoCheckoutModal from '../components/DemoCheckoutModal';
import { usePayForwardStatus } from '../hooks/useMembership';
import { DemoMethod } from '../types';
import { daysUntil, formatDate, formatPlainDate, rm } from '../utils';
import { Button, C, Card, CardLabel, Chip, ChipRow, Field, IconLine, Notice, S, StatRow, SwitchRow, page, t } from '../../../ui';

const AMOUNTS = [1, 2, 5, 10];

const HOW = [
    'Anyone can donate any time. Every ringgit goes into one shared pool.',
    'Pay Forward Day is the last day of each month (EcoBite may move it to another day in the last week).',
    'That day, every paid meal reserved is covered by the pool, first come first served, until the money runs out.',
    'Stalls are still paid in full from the pool, so surplus food stays worth listing.',
];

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
            keyboardShouldPersistTaps="handled"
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
            {status?.is_promo_day ? (
                <Notice
                    icon="calendar" tone="ink" title="Pay Forward Day is today!"
                    text="Paid meals you reserve are covered while the pool lasts."
                />
            ) : null}

            {/* Pool */}
            <Card>
                <CardLabel icon="heart-outline" label="Pay Forward pool" />
                <Text style={t.display}>{rm(status?.balance)}</Text>
                <Text style={t.body}>≈ {mealsAtRm2} meal{mealsAtRm2 === 1 ? '' : 's'} at {rm(2)} ready to be covered</Text>
                {status && !status.is_promo_day ? (
                    <IconLine icon="calendar-outline">
                        Next Pay Forward Day: {formatPlainDate(status.promo_date)}{days !== null ? ` (in ${days} day${days === 1 ? '' : 's'})` : ''}
                    </IconLine>
                ) : null}
                {status ? (
                    <View style={styles.stats}>
                        <StatRow label="Donated this month" value={rm(status.donated_this_month)} />
                        <StatRow label="Donors" value={String(status.donors_this_month)} />
                        <StatRow label="Meals covered" value={String(status.meals_covered_this_month)} last />
                    </View>
                ) : null}
            </Card>

            {/* Donate */}
            <Text style={styles.section} accessibilityRole="header">Donate</Text>
            <View style={{ gap: S.md }}>
                <ChipRow>
                    {AMOUNTS.map((a) => (
                        <Chip key={a} label={rm(a)} active={!custom.trim() && amount === a} onPress={() => { setAmount(a); setCustom(''); }} />
                    ))}
                </ChipRow>
                <Field label={`Other amount (${rm(1)} – ${rm(500)})`} keyboardType="decimal-pad" value={custom} onChangeText={setCustom} />
                <Field label="Message for students (optional)" value={message} onChangeText={setMessage} maxLength={200} />
                <SwitchRow label="Donate anonymously" value={anonymous} onChange={setAnonymous} />
                <Button
                    icon="heart" label={`Pay Forward${validAmount ? ` ${rm(chosen)}` : ''}`}
                    disabled={!validAmount} onPress={() => setCheckoutOpen(true)}
                />
            </View>

            {/* How it works: numbered because the order matters */}
            <Text style={[styles.section, { marginTop: S.xl }]} accessibilityRole="header">How it works</Text>
            <Card style={{ gap: S.sm }}>
                {HOW.map((text, i) => (
                    <View key={i} style={styles.how}>
                        <Text style={[t.strong, { width: 16 }]}>{i + 1}</Text>
                        <Text style={[t.body, { flex: 1 }]}>{text}</Text>
                    </View>
                ))}
            </Card>

            {/* My donations */}
            {mine.length > 0 ? (
                <>
                    <Text style={styles.section} accessibilityRole="header">My donations</Text>
                    <Card style={{ paddingVertical: S.sm }}>
                        <StatRow label="Total" value={rm(status?.my_total_donated)} />
                        {mine.map((d, i) => (
                            <View key={d.id} style={[styles.donation, i === mine.length - 1 && { borderBottomWidth: 0 }]}>
                                <View style={{ flex: 1 }}>
                                    <Text style={t.strong}>{rm(d.amount)}{d.is_anonymous ? ', anonymous' : ''}</Text>
                                    {d.message ? <Text style={t.body}>"{d.message}"</Text> : null}
                                </View>
                                <Text style={[t.small, { color: C.inkSoft }]}>{formatDate(d.created_at)}</Text>
                            </View>
                        ))}
                    </Card>
                </>
            ) : null}

            <Text style={[t.small, { color: C.inkSoft }]}>Donations are voluntary and not refundable. Demo payments: no real money moves.</Text>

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

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: C.ground },
    content: { ...page, padding: S.lg, paddingBottom: S.xxl },
    section: { ...StyleSheet.flatten(t.title), marginTop: S.md, marginBottom: S.sm },
    stats: { marginTop: S.md, borderTopWidth: 1, borderTopColor: C.line },
    how: { flexDirection: 'row', gap: S.sm },
    donation: { flexDirection: 'row', gap: S.md, paddingVertical: S.sm, borderBottomWidth: 1, borderBottomColor: C.line },
});
