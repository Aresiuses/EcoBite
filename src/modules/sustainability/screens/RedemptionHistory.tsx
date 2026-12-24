// UC-SU03: Points balance and history
// One ledger: points earned from every verified claim + points spent on rewards (with voucher codes).
// v1.1: tap a redeemed reward to open its voucher QR again (VoucherQrModal).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, FlatList, Pressable, StyleSheet, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { LedgerEntry, Redemption, Voucher, collectLabel } from '../types';
import { penaltyText } from '../../tapau/codes';
import VoucherQrModal from '../components/VoucherQrModal';
import { C, Card, Chip, ChipRow, EmptyState, IconName, LoadingCards, Notice, R, S, StatRow, page, t } from '../../../ui';

interface Props {
    studentId: string;
    balance: number;
    refreshKey: number;
}

/** Entry ids start with where they come from: claim, tapau, reward, penalty. */
const ICONS: Record<string, IconName> = { c: 'leaf-outline', t: 'bag-handle-outline', r: 'gift-outline', p: 'alert-circle-outline' };

type Filter = 'all' | LedgerEntry['kind'];

const FILTERS: Record<Filter, string> = { all: 'All', earned: 'Earned', spent: 'Redeemed', penalty: 'Penalties' };

interface ClaimRow {
    id: string;
    claimed_at: string | null;
    created_at: string;
    points_awarded: number | null;
    co2_prevented_kg: number | null;
    byoc_verified: boolean | null;
    listings: { item_name: string } | null;
}

function formatDate(iso: string): string {
    const d = new Date(iso);
    return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
    })}`;
}

export default function RedemptionHistory({ studentId, balance, refreshKey }: Props) {
    const [entries, setEntries] = useState<LedgerEntry[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [filter, setFilter] = useState<Filter>('all');
    const [errorText, setErrorText] = useState<string | null>(null);
    const [openVoucher, setOpenVoucher] = useState<Voucher | null>(null);

    const load = useCallback(async () => {
        const [claimsRes, redemptionsRes, carriedRes, penaltiesRes] = await Promise.all([
            supabase
                .from('reservations')
                .select('id, claimed_at, created_at, points_awarded, co2_prevented_kg, byoc_verified, listings(item_name)')
                .eq('student_id', studentId)
                .eq('status', 'claimed')
                .order('created_at', { ascending: false }),
            supabase
                .from('reward_redemptions')
                .select('*, reward_store(title, category), collect_vendor:vendors!reward_redemptions_collect_vendor_id_fkey(stall_name, campus_hub)')
                .eq('student_id', studentId)
                .order('created_at', { ascending: false }),
            // v1.3: bonus points for bringing meals back for others
            supabase
                .from('tapau_members')
                .select('id, item_name, bonus_points, delivered_at')
                .eq('host_id', studentId)
                .eq('status', 'delivered'),
            supabase
                .from('tapau_penalties')
                .select('id, reason, points_lost, demerits, created_at')
                .eq('student_id', studentId)
                .gt('points_lost', 0),
        ]);
        if (carriedRes.error) console.warn('[sustainability] load tapau bonus failed:', carriedRes.error.message);
        const lost: LedgerEntry[] = (penaltiesRes.data ?? []).map((p) => ({
            id: `p-${p.id}`,
            kind: 'penalty',
            title: 'Tapau Buddy penalty',
            subtitle: penaltyText(p.reason),
            points: Number(p.points_lost),
            date: p.created_at,
        }));
        const carried: LedgerEntry[] = (carriedRes.data ?? []).map((m) => ({
            id: `t-${m.id}`,
            kind: 'earned',
            title: `Tapau Buddy: ${m.item_name ?? 'meal'}`,
            subtitle: 'Brought back for a neighbour',
            points: Number(m.bonus_points),
            date: m.delivered_at,
        }));

        const err = claimsRes.error?.message ?? redemptionsRes.error?.message ?? null;
        setErrorText(err);

        const earned: LedgerEntry[] = ((claimsRes.data ?? []) as unknown as ClaimRow[]).map((c) => ({
            id: `c-${c.id}`,
            kind: 'earned',
            title: c.listings?.item_name ?? 'Rescued meal',
            subtitle: `${Number(c.co2_prevented_kg ?? 0).toFixed(2)} kg CO₂e prevented${c.byoc_verified ? ', BYOC bonus' : ''}`,
            points: Number(c.points_awarded ?? 0),
            date: c.claimed_at ?? c.created_at,
        }));

        const spent: LedgerEntry[] = ((redemptionsRes.data ?? []) as Redemption[]).map((r) => {
            const cv = Array.isArray(r.collect_vendor) ? r.collect_vendor[0] : r.collect_vendor;
            return {
            id: `r-${r.id}`,
            kind: 'spent' as const,
            title: r.reward_store?.title ?? 'Reward',
            subtitle: r.redemption_code ? '' : 'Redeemed', // with a code, the row shows the code and its state
            points: Number(r.points_spent ?? r.points_used ?? 0),
            date: r.created_at,
            voucher: r.redemption_code
                ? {
                    code: r.redemption_code,
                    title: r.reward_store?.title ?? 'Reward',
                    status: r.status ?? 'issued',
                    usedAt: r.used_at ?? null,
                    pointsSpent: Number(r.points_spent ?? r.points_used ?? 0),
                    expiresAt: r.expires_at ?? null,
                    collectAt: collectLabel(r.collect_scope, cv?.stall_name, cv?.campus_hub),
                }
                : undefined,
            };
        });

        setEntries([...earned, ...carried, ...spent, ...lost].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
        setLoading(false);
        setRefreshing(false);
    }, [studentId]);

    useEffect(() => {
        load();
    }, [load, refreshKey]);

    const shown = useMemo(
        () => (filter === 'all' ? entries : entries.filter((e) => e.kind === filter)),
        [entries, filter]
    );

    const total = (kind: LedgerEntry['kind']) => entries.filter((e) => e.kind === kind).reduce((s, e) => s + e.points, 0);

    if (loading) return <View style={styles.list}><LoadingCards /></View>;

    return (
        <>
        <FlatList
            style={styles.container}
            data={shown}
            keyExtractor={(e) => e.id}
            contentContainerStyle={styles.list}
            refreshControl={
                <RefreshControl
                    refreshing={refreshing}
                    onRefresh={() => {
                        setRefreshing(true);
                        load();
                    }}
                    colors={[C.action]}
                />
            }
            ListHeaderComponent={
                <View style={{ marginBottom: S.lg }}>
                    {errorText ? <Notice icon="alert-circle-outline" tone="danger" title={`Could not load everything: ${errorText}`} /> : null}
                    <Card style={{ paddingVertical: S.sm }}>
                        <StatRow label="Balance" value={`${balance}`} />
                        <StatRow label="Earned" value={`+${total('earned')}`} />
                        <StatRow label="Spent" value={`−${total('spent')}`} />
                        <StatRow label="Penalties" value={`−${total('penalty')}`} last />
                    </Card>
                    <ChipRow>
                        {(Object.keys(FILTERS) as Filter[]).map((f) => (
                            <Chip
                                key={f} label={FILTERS[f]}
                                active={filter === f} onPress={() => setFilter(f)}
                            />
                        ))}
                    </ChipRow>
                </View>
            }
            ListEmptyComponent={
                filter === 'spent'
                    ? <EmptyState title="No redemptions yet." />
                    : filter === 'penalty' ? <EmptyState title="No penalties." />
                    : <EmptyState title="No points yet." text="Claim a meal to start earning!" />
            }
            renderItem={({ item, index }) => {
                const { voucher } = item;
                const used = voucher?.status === 'used';
                const expired = !used && !!voucher?.expiresAt && new Date(voucher.expiresAt).getTime() <= Date.now();
                const usable = !!voucher && !used && !expired;
                return (
                    <Pressable
                        style={({ pressed }) => [
                            styles.row, index === 0 && styles.first, index === shown.length - 1 && styles.last, pressed && { opacity: 0.75 },
                        ]}
                        disabled={!voucher}
                        accessibilityRole={voucher ? 'button' : undefined}
                        onPress={() => voucher && setOpenVoucher(voucher)}
                    >
                        <Ionicons name={ICONS[item.id[0]] ?? 'leaf-outline'} size={22} color={C.ink} />
                        <View style={{ flex: 1 }}>
                            <Text style={t.strong}>{item.title}</Text>
                            {voucher ? <Text style={t.small}>Code <Text style={[t.code, styles.code]}>{voucher.code}</Text></Text> : null}
                            {item.subtitle ? <Text style={t.small}>{item.subtitle}</Text> : null}
                            <Text style={[t.small, { color: C.inkSoft }]}>{formatDate(item.date)}</Text>
                            {voucher ? (
                                <View style={styles.state}>
                                    {usable ? <Ionicons name="qr-code-outline" size={18} color={C.action} /> : null}
                                    <Text style={[t.smallStrong, { color: usable ? C.action : C.inkSoft }]}>
                                        {used ? 'Used' : expired ? 'Expired' : 'Tap to show QR'}
                                    </Text>
                                </View>
                            ) : null}
                        </View>
                        <Text style={t.button}>{item.kind === 'earned' ? '+' : '−'}{item.points}</Text>
                    </Pressable>
                );
            }}
        />
        <VoucherQrModal voucher={openVoucher} onClose={() => setOpenVoucher(null)} onUsed={load} />
        </>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: C.ground },
    list: { ...page, padding: S.lg, paddingBottom: S.xxl },
    // The entries are one white sheet with lines between them
    row: {
        flexDirection: 'row', alignItems: 'flex-start', gap: S.md, backgroundColor: C.card, padding: S.lg, paddingVertical: S.md,
        borderBottomWidth: 1, borderBottomColor: C.line,
    },
    first: { borderTopLeftRadius: R.card, borderTopRightRadius: R.card },
    last: { borderBottomLeftRadius: R.card, borderBottomRightRadius: R.card, borderBottomWidth: 0 },
    code: { fontSize: t.small.fontSize, lineHeight: t.small.lineHeight },
    state: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: S.xs },
});
