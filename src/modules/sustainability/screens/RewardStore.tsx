// UC-SU04: Browse the redemption store
// UC-SU05: Redeem points (atomic, via supabase.rpc('redeem_reward'))
// UC-SU06: Check balance before redeeming (UI check here + server check inside the RPC)
// v1.1: after redeeming, the student gets a voucher QR to show at the counter (VoucherQrModal).
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet, RefreshControl, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { REWARD_CATEGORY_ICON, isItemReward } from '../constants';
import { RedeemResult, Reward, RewardCollection, Voucher, collectLabel } from '../types';
import VoucherQrModal from '../components/VoucherQrModal';
import { Button, C, Card, EmptyState, IconLine, IconName, LoadingCards, PlainBar, S, page, t } from '../../../ui';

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
        if (p) return { label: `${p.stall_name}${p.campus_hub ? `, ${p.campus_hub}` : ''} (${collection?.desasiswa} partner stall)`, blocked: false };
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

    if (loading) return <View style={styles.list}><LoadingCards /></View>;

    return (
        <View style={styles.container}>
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
                        colors={[C.action]}
                    />
                }
                ListHeaderComponent={
                    <View style={styles.balance}>
                        <Text style={t.body}>Your balance:</Text>
                        <Text style={t.price}>{balance} pts</Text>
                    </View>
                }
                ListEmptyComponent={<EmptyState title="No rewards available right now." text="Check back soon!" />}
                renderItem={({ item }) => {
                    const outOfStock = item.stock !== null && item.stock <= 0;
                    const where = whereToCollect(item);
                    const affordable = balance >= item.points_cost;
                    const icon = (REWARD_CATEGORY_ICON[item.category ?? 'other'] ?? 'star-outline') as IconName;
                    const quiet = outOfStock || !affordable; // rewards you can get now stand out from these

                    return (
                        <Card>
                            <View style={styles.top}>
                                <Ionicons name={icon} size={22} color={quiet ? C.inkSoft : C.ink} style={{ marginTop: 2 }} />
                                <Text style={[t.title, { flex: 1 }, quiet && { color: C.inkSoft }]}>{item.title ?? item.reward_name}</Text>
                                <Text style={[t.title, quiet && { color: C.inkSoft }]}>{item.points_cost} pts</Text>
                            </View>
                            {item.description ? <Text style={[t.body, { marginTop: S.xs }]}>{item.description}</Text> : null}
                            <IconLine icon={where.blocked ? 'alert-circle-outline' : 'location-outline'} color={where.blocked ? C.cili : C.ink}>
                                {where.label}
                            </IconLine>
                            <IconLine icon="layers-outline">{item.stock === null ? 'Unlimited' : outOfStock ? 'Out of stock' : `${item.stock} left`}</IconLine>

                            {!affordable && !outOfStock ? (
                                <View style={{ marginTop: S.md, gap: S.xs }}>
                                    <Text style={t.strong}>{item.points_cost - balance} pts to go</Text>
                                    <PlainBar share={balance / Math.max(1, item.points_cost)} />
                                </View>
                            ) : null}

                            <Button
                                style={{ marginTop: S.lg }}
                                label={outOfStock ? 'Out of stock' : affordable ? 'Redeem' : 'Not enough points'}
                                unavailable={!outOfStock && (!affordable || where.blocked)}
                                loading={redeemingId === item.id}
                                disabled={outOfStock || redeemingId !== null}
                                onPress={() => confirmRedeem(item)}
                            />
                        </Card>
                    );
                }}
            />

            {/* Redemption voucher (QR to scan at the counter) */}
            <VoucherQrModal voucher={voucher} onClose={() => setVoucher(null)} />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: C.ground },
    list: { ...page, padding: S.lg, paddingBottom: S.xxl },
    balance: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: S.sm, marginBottom: S.md },
    top: { flexDirection: 'row', alignItems: 'flex-start', gap: S.sm },
});
