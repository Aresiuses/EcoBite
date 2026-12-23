// UC-SU03: Points balance and history
// One ledger: points earned from every verified claim + points spent on rewards (with voucher codes).
// v1.1: tap a redeemed reward to open its voucher QR again (VoucherQrModal).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    View, Text, FlatList, StyleSheet, TouchableOpacity, RefreshControl, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { COLORS } from '../constants';
import { LedgerEntry, Redemption, Voucher, collectLabel } from '../types';
import VoucherQrModal from '../components/VoucherQrModal';

interface Props {
    studentId: string;
    balance: number;
    refreshKey: number;
}

type Filter = 'all' | 'earned' | 'spent';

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
            kind: 'spent',
            title: 'Tapau Buddy penalty',
            subtitle: `${p.reason} · ${p.demerits >= 2 ? 'offence' : 'warning'}`,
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
            subtitle: `${Number(c.co2_prevented_kg ?? 0).toFixed(2)} kg CO₂e prevented${c.byoc_verified ? ' · BYOC bonus' : ''}`,
            points: Number(c.points_awarded ?? 0),
            date: c.claimed_at ?? c.created_at,
        }));

        const spent: LedgerEntry[] = ((redemptionsRes.data ?? []) as Redemption[]).map((r) => {
            const expired = r.status !== 'used' && !!r.expires_at && new Date(r.expires_at).getTime() <= Date.now();
            const cv = Array.isArray(r.collect_vendor) ? r.collect_vendor[0] : r.collect_vendor;
            return {
            id: `r-${r.id}`,
            kind: 'spent' as const,
            title: r.reward_store?.title ?? 'Reward',
            subtitle: r.redemption_code
                ? `Code ${r.redemption_code} · ${r.status === 'used' ? 'used' : expired ? 'expired' : 'tap to show QR'}`
                : 'Redeemed',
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

    const totalEarned = entries.filter((e) => e.kind === 'earned').reduce((s, e) => s + e.points, 0);
    const totalSpent = entries.filter((e) => e.kind === 'spent').reduce((s, e) => s + e.points, 0);

    if (loading) {
        return (
            <View style={styles.center}>
                <ActivityIndicator color={COLORS.green} />
            </View>
        );
    }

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
                    colors={[COLORS.green]}
                />
            }
            ListHeaderComponent={
                <View style={{ gap: 12, marginBottom: 4 }}>
                    {errorText && <Text style={styles.error}>Could not load everything: {errorText}</Text>}
                    <View style={styles.summary}>
                        <SummaryItem label="Balance" value={`${balance}`} color={COLORS.greenDark} />
                        <View style={styles.vDivider} />
                        <SummaryItem label="Earned" value={`+${totalEarned}`} color={COLORS.green} />
                        <View style={styles.vDivider} />
                        <SummaryItem label="Spent" value={`−${totalSpent}`} color={COLORS.red} />
                    </View>
                    <View style={styles.filters}>
                        {(['all', 'earned', 'spent'] as Filter[]).map((f) => (
                            <TouchableOpacity
                                key={f}
                                style={[styles.chip, filter === f && styles.chipActive]}
                                onPress={() => setFilter(f)}
                            >
                                <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>
                                    {f === 'all' ? 'All' : f === 'earned' ? 'Earned' : 'Redeemed'}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                </View>
            }
            ListEmptyComponent={
                <View style={styles.empty}>
                    <Ionicons name="receipt-outline" size={36} color={COLORS.muted} />
                    <Text style={styles.emptyText}>
                        {filter === 'spent' ? 'No redemptions yet.' : 'No points yet. Claim a meal to start earning!'}
                    </Text>
                </View>
            }
            renderItem={({ item }) => {
                const earned = item.kind === 'earned';
                const voucher = item.voucher;
                const usable = !!voucher && voucher.status !== 'used'
                    && !(voucher.expiresAt && new Date(voucher.expiresAt).getTime() <= Date.now());
                return (
                    <TouchableOpacity
                        style={styles.row}
                        activeOpacity={voucher ? 0.7 : 1}
                        disabled={!voucher}
                        onPress={() => voucher && setOpenVoucher(voucher)}
                    >
                        <View style={[styles.rowIcon, { backgroundColor: earned ? COLORS.greenLight : COLORS.redLight }]}>
                            <Ionicons
                                name={earned ? 'leaf-outline' : 'gift-outline'}
                                size={18}
                                color={earned ? COLORS.green : COLORS.red}
                            />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={styles.rowTitle} numberOfLines={1}>{item.title}</Text>
                            <Text style={styles.rowSub} numberOfLines={1}>{item.subtitle}</Text>
                            <Text style={styles.rowDate}>{formatDate(item.date)}</Text>
                        </View>
                        <View style={{ alignItems: 'flex-end', gap: 2 }}>
                            <Text style={[styles.rowPoints, { color: earned ? COLORS.green : COLORS.red }]}>
                                {earned ? '+' : '−'}{item.points}
                            </Text>
                            {usable && <Ionicons name="qr-code-outline" size={16} color={COLORS.greenDark} />}
                        </View>
                    </TouchableOpacity>
                );
            }}
        />
        <VoucherQrModal voucher={openVoucher} onClose={() => setOpenVoucher(null)} onUsed={load} />
        </>
    );
}

function SummaryItem({ label, value, color }: { label: string; value: string; color: string }) {
    return (
        <View style={styles.summaryItem}>
            <Text style={[styles.summaryValue, { color }]}>{value}</Text>
            <Text style={styles.summaryLabel}>{label}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bg },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.bg },
    list: { padding: 16, paddingBottom: 32, gap: 10 },
    error: { color: COLORS.red, fontSize: 12 },
    summary: {
        flexDirection: 'row', backgroundColor: COLORS.card, borderRadius: 14, borderWidth: 1,
        borderColor: COLORS.border, paddingVertical: 14,
    },
    summaryItem: { flex: 1, alignItems: 'center' },
    summaryValue: { fontSize: 20, fontWeight: '800' },
    summaryLabel: { fontSize: 11, color: COLORS.muted, marginTop: 2 },
    vDivider: { width: 1, backgroundColor: COLORS.border },
    filters: { flexDirection: 'row', gap: 8 },
    chip: {
        paddingVertical: 6, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1,
        borderColor: COLORS.border, backgroundColor: COLORS.card,
    },
    chipActive: { backgroundColor: COLORS.greenLight, borderColor: COLORS.green },
    chipText: { fontSize: 12, color: COLORS.muted, fontWeight: '600' },
    chipTextActive: { color: COLORS.greenDark, fontWeight: '800' },
    empty: { alignItems: 'center', gap: 8, paddingTop: 50 },
    emptyText: { color: COLORS.muted, fontSize: 13, textAlign: 'center' },
    row: {
        flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: COLORS.card,
        borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, padding: 12,
    },
    rowIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    rowTitle: { fontSize: 14, fontWeight: '700', color: COLORS.text },
    rowSub: { fontSize: 12, color: COLORS.muted, marginTop: 1 },
    rowDate: { fontSize: 11, color: COLORS.muted, marginTop: 2 },
    rowPoints: { fontSize: 16, fontWeight: '800' },
});
