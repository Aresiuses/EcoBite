import React, { useState, useEffect, useCallback } from 'react';
import {
    View, Text, TouchableOpacity, ScrollView, StyleSheet,
    Alert, ActivityIndicator, RefreshControl
} from 'react-native';
import { supabase } from '../../../lib/supabase';
import { Vendor, SurplusListing } from '../../../types/database';

interface ListingWithReservations extends SurplusListing {
    pendingPortions: number;
    claimedPortions: number;
}

export default function ActiveListingsScreen() {
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [vendor, setVendor] = useState<Vendor | null>(null);
    const [listings, setListings] = useState<ListingWithReservations[]>([]);
    const [updatingId, setUpdatingId] = useState<string | null>(null);

    const fetchActiveListings = useCallback(async () => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
            setLoading(false);
            return;
        }

        const { data: vendorData } = await supabase
            .from('vendors')
            .select('*')
            .eq('owner_id', user.id)
            .single();

        if (!vendorData) {
            setLoading(false);
            return;
        }
        setVendor(vendorData);

        // Fetch active or sold_out listings created today
        const { data: listingRows, error } = await supabase
            .from('listings')
            .select('*')
            .eq('vendor_id', vendorData.id)
            .in('status', ['active', 'sold_out'])
            .order('created_at', { ascending: false });

        if (error || !listingRows) {
            setLoading(false);
            return;
        }

        // Fetch reservations for these listings to compute pending vs claimed counts
        const listingIds = listingRows.map((l) => l.id);
        let resRows: { listing_id: string; portions_reserved: number; status: string }[] = [];

        if (listingIds.length > 0) {
            const { data: rData } = await supabase
                .from('reservations')
                .select('listing_id, portions_reserved, status')
                .in('listing_id', listingIds)
                .in('status', ['pending', 'claimed']);
            if (rData) resRows = rData;
        }

        const enriched: ListingWithReservations[] = listingRows.map((item) => {
            const matching = resRows.filter((r) => r.listing_id === item.id);
            const pendingPortions = matching
                .filter((r) => r.status === 'pending')
                .reduce((sum, r) => sum + r.portions_reserved, 0);
            const claimedPortions = matching
                .filter((r) => r.status === 'claimed')
                .reduce((sum, r) => sum + r.portions_reserved, 0);

            return {
                ...item,
                pendingPortions,
                claimedPortions,
            };
        });

        setListings(enriched);
        setLoading(false);
    }, []);

    useEffect(() => {
        fetchActiveListings();

        // Subscribe to realtime changes on listings & reservations
        const channel = supabase
            .channel('vendor-inventory-sync')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'listings' }, () => {
                fetchActiveListings();
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'reservations' }, () => {
                fetchActiveListings();
            })
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [fetchActiveListings]);

    const onRefresh = async () => {
        setRefreshing(true);
        await fetchActiveListings();
        setRefreshing(false);
    };

    async function handleAdjustWalkInStock(item: ListingWithReservations, delta: number) {
        const newRemaining = item.remaining_portions + delta;

        if (newRemaining < 0) {
            Alert.alert(
                'Cannot Reduce Further',
                'Unreserved portions are already at 0. Active student reservations cannot be overwritten.'
            );
            return;
        }

        setUpdatingId(item.id);
        const newStatus = newRemaining === 0 ? 'sold_out' : 'active';

        // Only increase total_portions if adding extra stock above the original batch size
        const updatedTotal =
            delta > 0 && newRemaining + item.pendingPortions + item.claimedPortions > item.total_portions
                ? item.total_portions + delta
                : item.total_portions;

        const { error } = await supabase
            .from('listings')
            .update({
                remaining_portions: newRemaining,
                total_portions: updatedTotal,
                status: newStatus,
            })
            .eq('id', item.id);

        setUpdatingId(null);
        if (error) {
            Alert.alert('Update Failed', error.message);
        } else {
            fetchActiveListings();
        }
    }

    function confirmCloseListing(item: ListingWithReservations) {
        const warningMsg =
            item.pendingPortions > 0
                ? `There are still ${item.pendingPortions} reserved portion(s) waiting for student pickup. Closing this listing will stop new reservations while letting existing students collect.`
                : 'Close this listing now? Remaining unreserved portions will be marked as ended.';

        Alert.alert('Close Surplus Listing?', warningMsg, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Close Listing',
                style: 'destructive',
                onPress: async () => {
                    setUpdatingId(item.id);
                    const { error } = await supabase
                        .from('listings')
                        .update({
                            status: 'cancelled',
                            remaining_portions: 0,
                        })
                        .eq('id', item.id);

                    setUpdatingId(null);
                    if (error) Alert.alert('Error', error.message);
                    else fetchActiveListings();
                },
            },
        ]);
    }

    function getMinutesRemaining(expiresAt: string) {
        const diffMs = new Date(expiresAt).getTime() - Date.now();
        if (diffMs <= 0) return 'Expired';
        const mins = Math.ceil(diffMs / 60000);
        return `${mins} min${mins === 1 ? '' : 's'} left`;
    }

    if (loading) return <ActivityIndicator style={{ flex: 1 }} size="large" color="#16a34a" />;

    return (
        <ScrollView
            style={styles.container}
            contentContainerStyle={{ paddingBottom: 40 }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
            <Text style={styles.header}>Live Surplus Inventory</Text>
            <Text style={styles.subtext}>
                Adjust unreserved stock for walk-in buyers or close listings early.
            </Text>

            {listings.length === 0 ? (
                <View style={styles.emptyCard}>
                    <Text style={styles.emptyTitle}>No Active Surplus Drops</Text>
                    <Text style={styles.emptySub}>
                        Tap "+ Quick Drop" below to publish unsold food items before closing time.
                    </Text>
                </View>
            ) : (
                listings.map((item) => {
                    const isExpired = new Date(item.expires_at).getTime() <= Date.now();
                    const isBusy = updatingId === item.id;

                    return (
                        <View key={item.id} style={styles.card}>
                            {/* Top Row: Dish Name & Status Badge */}
                            <View style={styles.cardHeader}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.itemTitle}>{item.item_name}</Text>
                                    <Text style={styles.priceTag}>
                                        {Number(item.discounted_price) === 0
                                            ? 'FREE AID'
                                            : `RM ${Number(item.discounted_price).toFixed(2)}`}{' '}
                                        • {item.weight_per_portion_kg} kg/portion
                                    </Text>
                                </View>

                                <View
                                    style={[
                                        styles.statusBadge,
                                        isExpired
                                            ? styles.badgeExpired
                                            : item.status === 'sold_out'
                                                ? styles.badgeSoldOut
                                                : styles.badgeActive,
                                    ]}
                                >
                                    <Text style={styles.statusText}>
                                        {isExpired
                                            ? 'EXPIRED'
                                            : item.status === 'sold_out'
                                                ? 'ALL RESERVED'
                                                : getMinutesRemaining(item.expires_at)}
                                    </Text>
                                </View>
                            </View>

                            {/* Breakdown Metrics */}
                            <View style={styles.metricsRow}>
                                <View style={styles.metricBox}>
                                    <Text style={styles.metricNum}>{item.remaining_portions}</Text>
                                    <Text style={styles.metricLabel}>Unreserved</Text>
                                </View>
                                <View style={styles.metricBox}>
                                    <Text style={[styles.metricNum, { color: '#d97706' }]}>
                                        {item.pendingPortions}
                                    </Text>
                                    <Text style={styles.metricLabel}>Awaiting Pickup</Text>
                                </View>
                                <View style={styles.metricBox}>
                                    <Text style={[styles.metricNum, { color: '#16a34a' }]}>
                                        {item.claimedPortions}
                                    </Text>
                                    <Text style={styles.metricLabel}>Claimed</Text>
                                </View>
                            </View>

                            {/* Walk-in Stock Stepper & Close Button */}
                            <View style={styles.actionsRow}>
                                <View style={styles.stepperGroup}>
                                    <Text style={styles.stepperTitle}>Walk-in Stock:</Text>
                                    <TouchableOpacity
                                        style={[styles.stepBtn, (isBusy || item.remaining_portions === 0) && styles.btnDisabled]}
                                        disabled={isBusy || item.remaining_portions === 0}
                                        onPress={() => handleAdjustWalkInStock(item, -1)}
                                    >
                                        <Text style={styles.stepBtnText}>-1</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={[styles.stepBtn, isBusy && styles.btnDisabled]}
                                        disabled={isBusy}
                                        onPress={() => handleAdjustWalkInStock(item, 1)}
                                    >
                                        <Text style={styles.stepBtnText}>+1</Text>
                                    </TouchableOpacity>
                                </View>

                                <TouchableOpacity
                                    style={styles.closeBtn}
                                    disabled={isBusy}
                                    onPress={() => confirmCloseListing(item)}
                                >
                                    <Text style={styles.closeBtnText}>Close Listing</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    );
                })
            )}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f8fafc', padding: 20 },
    header: { fontSize: 22, fontWeight: '700', color: '#0f172a' },
    subtext: { fontSize: 13, color: '#64748b', marginTop: 4, marginBottom: 16 },
    emptyCard: { backgroundColor: '#fff', padding: 24, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', alignItems: 'center', marginTop: 12 },
    emptyTitle: { fontSize: 16, fontWeight: '700', color: '#334155', marginBottom: 4 },
    emptySub: { fontSize: 13, color: '#64748b', textAlign: 'center', lineHeight: 18 },
    card: { backgroundColor: '#fff', borderRadius: 12, padding: 16, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 14 },
    cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
    itemTitle: { fontSize: 17, fontWeight: '700', color: '#0f172a' },
    priceTag: { fontSize: 13, color: '#475569', marginTop: 2, fontWeight: '500' },
    statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
    badgeActive: { backgroundColor: '#dcfce7' },
    badgeSoldOut: { backgroundColor: '#fef3c7' },
    badgeExpired: { backgroundColor: '#fee2e2' },
    statusText: { fontSize: 11, fontWeight: '800', color: '#0f172a' },
    metricsRow: { flexDirection: 'row', backgroundColor: '#f8fafc', borderRadius: 8, paddingVertical: 10, marginBottom: 12 },
    metricBox: { flex: 1, alignItems: 'center' },
    metricNum: { fontSize: 18, fontWeight: '800', color: '#0f172a' },
    metricLabel: { fontSize: 11, color: '#64748b', marginTop: 2, fontWeight: '600' },
    actionsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#f1f5f9', paddingTop: 12 },
    stepperGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    stepperTitle: { fontSize: 13, fontWeight: '600', color: '#334155' },
    stepBtn: { backgroundColor: '#e2e8f0', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
    stepBtnText: { fontWeight: '700', color: '#0f172a', fontSize: 13 },
    btnDisabled: { opacity: 0.4 },
    closeBtn: { backgroundColor: '#fee2e2', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8 },
    closeBtnText: { color: '#dc2626', fontWeight: '700', fontSize: 12 },
});