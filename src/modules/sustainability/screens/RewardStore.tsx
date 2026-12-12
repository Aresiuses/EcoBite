// UC-SU04: Browse the redemption store
// UC-SU05: Redeem points (atomic, via supabase.rpc('redeem_reward'))
// UC-SU06: Check balance before redeeming (UI check here + server check inside the RPC)
import React, { useCallback, useEffect, useState } from 'react';
import {
    View, Text, FlatList, StyleSheet, TouchableOpacity, RefreshControl, ActivityIndicator, Alert, Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { COLORS, REWARD_CATEGORY_ICON } from '../constants';
import { RedeemResult, Reward } from '../types';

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
    const [receipt, setReceipt] = useState<RedeemResult | null>(null);

    const load = useCallback(async () => {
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

    function confirmRedeem(reward: Reward) {
        if (balance < reward.points_cost) {
            Alert.alert(
                'Not enough points',
                `You have ${balance} pts. You need ${reward.points_cost - balance} more to redeem this.`
            );
            return;
        }
        Alert.alert(
            'Redeem reward?',
            `${reward.title ?? reward.reward_name}\n\n${reward.points_cost} pts will be deducted.\nBalance after: ${balance - reward.points_cost} pts`,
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
        setReceipt(data as RedeemResult);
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

            {/* Redemption receipt */}
            <Modal visible={!!receipt} transparent animationType="fade" onRequestClose={() => setReceipt(null)}>
                <View style={styles.backdrop}>
                    <View style={styles.modal}>
                        <Ionicons name="checkmark-circle" size={48} color={COLORS.green} />
                        <Text style={styles.modalTitle}>Redeemed!</Text>
                        <Text style={styles.modalSub}>{receipt?.reward_title}</Text>
                        <View style={styles.codeBox}>
                            <Text style={styles.codeLabel}>Show this code at the counter</Text>
                            <Text style={styles.code}>{receipt?.code}</Text>
                        </View>
                        <Text style={styles.modalSub}>
                            −{receipt?.points_spent} pts · New balance {receipt?.new_balance} pts
                        </Text>
                        <Text style={styles.modalHint}>You can find this code again under History.</Text>
                        <TouchableOpacity style={styles.doneBtn} onPress={() => setReceipt(null)}>
                            <Text style={styles.doneText}>Done</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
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
    backdrop: {
        flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', alignItems: 'center', justifyContent: 'center', padding: 24,
    },
    modal: { backgroundColor: '#fff', borderRadius: 18, padding: 22, alignItems: 'center', width: '100%', gap: 6 },
    modalTitle: { fontSize: 20, fontWeight: '800', color: COLORS.text },
    modalSub: { fontSize: 13, color: COLORS.muted, textAlign: 'center' },
    codeBox: {
        width: '100%', alignItems: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: COLORS.green,
        backgroundColor: COLORS.greenLight, borderRadius: 12, paddingVertical: 14, marginVertical: 8,
    },
    codeLabel: { fontSize: 11, color: COLORS.greenDark },
    code: { fontSize: 26, fontWeight: '800', letterSpacing: 2, color: COLORS.greenDark, marginTop: 4 },
    modalHint: { fontSize: 11, color: COLORS.muted },
    doneBtn: {
        marginTop: 10, backgroundColor: COLORS.green, borderRadius: 10, paddingVertical: 11, width: '100%', alignItems: 'center',
    },
    doneText: { color: '#fff', fontWeight: '800' },
});
