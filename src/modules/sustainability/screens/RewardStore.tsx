// UC-SU04: Browse the redemption store
// UC-SU05: Redeem points (atomic, via supabase.rpc('redeem_reward'))
// UC-SU06: Check balance before redeeming (UI check here + server check inside the RPC)
// v1.1: after redeeming, the student gets a voucher QR to show at the counter (VoucherQrModal).
import React, { useCallback, useEffect, useState } from 'react';
import {
    View, Text, FlatList, StyleSheet, TouchableOpacity, RefreshControl, ActivityIndicator, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { COLORS, REWARD_CATEGORY_ICON, isItemReward } from '../constants';
import { RedeemResult, Reward, RewardCollection, Voucher, collectLabel } from '../types';
import VoucherQrModal from '../components/VoucherQrModal';

interface Props {
    balance: number;
    onRedeemed: () => void; // reload profile + dashboard after spending points
    onRefreshBalance: () => void; // reload profile so the balance is up to date
}

export default function RewardStore({ balance, onRedeemed, onRefreshBalance }: Props) {
    const [rewards, setRewards] = useState<Reward[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [redeemingId, setRedeemingId] = useState<number | null>(null);
    const [voucher, setVoucher] = useState<Voucher | null>(null);
    const [collection, setCollection] = useState<RewardCollection | null>(null); // v1.2: my desasiswa partner stall

    const load = useCallback(async () => {
        supabase.rpc('my_reward_collection').then(({ data: c, error: ce }) => {
            if (ce) console.warn('[sustainability] my_reward_collection failed:', ce.message);
            else setCollection(c as RewardCollection);
        });
        const { data, error } = await supabase
            .from('reward_store')
            .select('*')
            .or('is_active.is.null,is_active.eq.true')
            .order('points_cost', { ascending: true });
        if (error) {
            console.warn('[sustainability] load rewards failed:', error.message);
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

    /** v1.2: where this reward is collected, and whether the student can collect it at all. */
    function whereToCollect(reward: Reward): { label: string; blocked: boolean } {
        if (reward.vendor_id) return { label: 'Only at the stall offering it', blocked: false };
        if (!isItemReward(reward.category)) return { label: 'Any EcoBite vendor', blocked: false };
        const p = collection?.partner;
        if (p) return { label: `${p.stall_name}${p.campus_hub ? ` · ${p.campus_hub}` : ''} (${collection?.desasiswa} partner stall)`, blocked: false };
        return {
            label: collection?.desasiswa
                ? `No partner stall for ${collection.desasiswa} yet`
                : 'Set your desasiswa to collect items',
            blocked: true,
        };
    }

    function confirmRedeem(reward: Reward) {
        const where = whereToCollect(reward);
        if (where.blocked) {
            Alert.alert('Not available yet', `${where.label}, so this item can't be collected. Drink vouchers work at any EcoBite vendor.`);
            return;
        }
        if (balance < reward.points_cost) {
            Alert.alert(
                'Not enough points',
                `You have ${balance} pts. You need ${reward.points_cost - balance} more to redeem this.`
            );
            return;
        }
        Alert.alert(
            'Redeem reward?',
            `${reward.title ?? reward.reward_name}\n📍 Collect at: ${where.label}\nValid for 7 days.\n\n${reward.points_cost} pts will be deducted.\nBalance after: ${balance - reward.points_cost} pts`,
            [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Redeem', onPress: () => redeem(reward) },
            ]
        );
    }

    async function redeem(reward: Reward) {
        setRedeemingId(reward.id);
        const { data, error } = await supabase.rpc('redeem_reward', { p_reward_id: reward.id });
        setRedeemingId(null);
        if (error) {
            Alert.alert('Redemption failed', error.message);
            load();
            return;
        }
        const result = data as RedeemResult;
        // v1.2: read back where to collect it and when it expires
        const { data: row } = await supabase
            .from('reward_redemptions')
            .select('expires_at, collect_scope, collect_vendor:vendors!reward_redemptions_collect_vendor_id_fkey(stall_name, campus_hub)')
            .eq('id', result.redemption_id)
            .maybeSingle();
        const cv = (row as any)?.collect_vendor;
        const cvRow = Array.isArray(cv) ? cv[0] : cv;
        setVoucher({
            code: result.code,
            title: result.reward_title,
            status: 'issued',
            pointsSpent: result.points_spent,
            newBalance: result.new_balance,
            expiresAt: (row as any)?.expires_at ?? null,
            collectAt: collectLabel((row as any)?.collect_scope, cvRow?.stall_name, cvRow?.campus_hub),
        });
        load();
        onRedeemed();
    }

    if (loading) {
        return (
            <View style={styles.center}>
                <ActivityIndicator color={COLORS.green} />
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <View style={styles.balanceBar}>
                <Ionicons name="sparkles" size={16} color={COLORS.greenDark} />
                <Text style={styles.balanceText}>
                    Your balance: <Text style={styles.balanceValue}>{balance} pts</Text>
                </Text>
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
                            onRefreshBalance();
                            load();
                        }}
                        colors={[COLORS.green]}
                    />
                }
                ListEmptyComponent={
                    <View style={styles.empty}>
                        <Ionicons name="gift-outline" size={36} color={COLORS.muted} />
                        <Text style={styles.emptyText}>No rewards available right now. Check back soon!</Text>
                    </View>
                }
                renderItem={({ item }) => {
                    const outOfStock = item.stock !== null && item.stock <= 0;
                    const where = whereToCollect(item);
                    const affordable = balance >= item.points_cost;
                    const disabled = outOfStock || redeemingId !== null;
                    const icon = (REWARD_CATEGORY_ICON[item.category ?? 'other'] ?? 'star-outline') as keyof typeof Ionicons.glyphMap;
                    const progress = Math.min(1, balance / Math.max(1, item.points_cost));

                    return (
                        <View style={[styles.card, outOfStock && { opacity: 0.55 }]}>
                            <View style={styles.cardTop}>
                                <View style={styles.iconBox}>
                                    <Ionicons name={icon} size={22} color={COLORS.green} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.title}>{item.title ?? item.reward_name}</Text>
                                    {!!item.description && <Text style={styles.desc}>{item.description}</Text>}
                                    <Text style={styles.stock}>
                                        {item.stock === null ? 'Unlimited' : outOfStock ? 'Out of stock' : `${item.stock} left`}
                                    </Text>
                                    <Text style={[styles.where, where.blocked && { color: COLORS.red }]}>
                                        📍 {where.label}
                                    </Text>
                                </View>
                                <View style={styles.costPill}>
                                    <Text style={styles.costText}>{item.points_cost} pts</Text>
                                </View>
                            </View>

                            {!affordable && !outOfStock && (
                                <View style={styles.progressWrap}>
                                    <View style={styles.progressTrack}>
                                        <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
                                    </View>
                                    <Text style={styles.progressText}>{item.points_cost - balance} pts to go</Text>
                                </View>
                            )}

                            <TouchableOpacity
                                style={[styles.redeemBtn, (!affordable || outOfStock) && styles.redeemBtnDisabled]}
                                disabled={disabled}
                                onPress={() => confirmRedeem(item)}
                                activeOpacity={0.8}
                            >
                                {redeemingId === item.id ? (
                                    <ActivityIndicator color="#fff" size="small" />
                                ) : (
                                    <Text style={[styles.redeemText, (!affordable || outOfStock) && styles.redeemTextDisabled]}>
                                        {outOfStock ? 'Out of stock' : affordable ? 'Redeem' : 'Not enough points'}
                                    </Text>
                                )}
                            </TouchableOpacity>
                        </View>
                    );
                }}
            />

            {/* Redemption voucher (QR to scan at the counter) */}
            <VoucherQrModal voucher={voucher} onClose={() => setVoucher(null)} />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bg },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.bg },
    balanceBar: {
        flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 12,
        padding: 12, borderRadius: 12, backgroundColor: COLORS.greenLight,
    },
    balanceText: { fontSize: 13, color: COLORS.greenDark },
    balanceValue: { fontWeight: '800' },
    list: { padding: 16, paddingBottom: 32, gap: 12 },
    empty: { alignItems: 'center', gap: 8, paddingTop: 60 },
    emptyText: { color: COLORS.muted, fontSize: 13, textAlign: 'center' },
    card: {
        backgroundColor: COLORS.card, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14, gap: 12,
    },
    cardTop: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
    iconBox: {
        width: 44, height: 44, borderRadius: 12, backgroundColor: COLORS.greenLight,
        alignItems: 'center', justifyContent: 'center',
    },
    title: { fontSize: 15, fontWeight: '800', color: COLORS.text },
    desc: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
    stock: { fontSize: 11, color: COLORS.amber, marginTop: 4, fontWeight: '600' },
    where: { fontSize: 11, color: COLORS.greenDark, marginTop: 3, fontWeight: '600' },
    costPill: { backgroundColor: COLORS.amberLight, paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8 },
    costText: { fontSize: 12, fontWeight: '800', color: COLORS.amber },
    progressWrap: { gap: 4 },
    progressTrack: { height: 6, borderRadius: 3, backgroundColor: COLORS.border, overflow: 'hidden' },
    progressFill: { height: 6, backgroundColor: COLORS.green },
    progressText: { fontSize: 11, color: COLORS.muted },
    redeemBtn: {
        backgroundColor: COLORS.green, borderRadius: 10, paddingVertical: 11, alignItems: 'center',
    },
    redeemBtnDisabled: { backgroundColor: COLORS.border },
    redeemText: { color: '#fff', fontWeight: '800', fontSize: 13 },
    redeemTextDisabled: { color: COLORS.muted },
});
