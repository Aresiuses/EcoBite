import React, { useState, useEffect, useCallback } from 'react';
import { rm } from '../../../lib/money';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { SurplusListing } from '../../../types/database';
import { markExpiredListings } from '../../food-safety';
import VendorPage, { VendorLoading } from '../components/VendorPage';
import { Button, C, Card, EmptyState, Notice, S, Stepper, Tag, TagRow, TimeStrip, t } from '../../../ui';

interface ListingWithReservations extends SurplusListing {
    pendingPortions: number;
    claimedPortions: number;
}

export default function ActiveListingsScreen() {
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [listings, setListings] = useState<ListingWithReservations[]>([]);
    const [loadError, setLoadError] = useState<string | null>(null); // so a failed load never looks like an empty list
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

        // Fetch active or sold_out listings created today
        const { data: listingRows, error } = await supabase
            .from('listings')
            .select('*')
            .eq('vendor_id', vendorData.id)
            .in('status', ['active', 'sold_out'])
            .order('created_at', { ascending: false });

        setLoadError(error?.message ?? null);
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
                ? `There ${item.pendingPortions === 1 ? 'is still 1 reserved portion' : `are still ${item.pendingPortions} reserved portions`} waiting for student pickup. Closing this listing will stop new reservations while letting existing students collect.`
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
                        // Keep remaining_portions as-is so Stats counts them as unsold, not rescued.
                        // status 'cancelled' already stops new reservations.
                        .update({ status: 'cancelled' })
                        .eq('id', item.id);

                    setUpdatingId(null);
                    if (error) Alert.alert('Error', error.message);
                    else fetchActiveListings();
                },
            },
        ]);
    }

    if (loading) return <VendorLoading />;

    return (
        <VendorPage
            title="Live Surplus Inventory"
            sub="Adjust unreserved stock for walk-in buyers or close listings early."
            refreshing={refreshing} onRefresh={onRefresh}
        >
            {loadError ? (
                <Notice icon="cloud-offline-outline" tone="danger" live title="Could not load your listings" text={`${loadError}\nTap to try again.`} onPress={fetchActiveListings} />
            ) : null}

            {listings.length === 0 && !loadError ? (
                <EmptyState title="No Active Surplus Drops" text={'Tap "Drop" below to publish unsold food items before closing time.'} />
            ) : (
                listings.map((item) => {
                    const isBusy = updatingId === item.id;
                    const soldOut = item.status === 'sold_out';
                    return (
                        <Card key={item.id}>
                            <View style={s.head}>
                                <Text style={[t.title, { flex: 1 }]} accessibilityRole="header">{item.item_name}</Text>
                                <Text style={t.price}>{Number(item.discounted_price) === 0 ? 'Free Aid' : rm(item.discounted_price)}</Text>
                            </View>
                            <Text style={[t.body, s.weight]}>{item.weight_per_portion_kg} kg per portion</Text>

                            {soldOut ? <TagRow style={{ marginBottom: S.sm }}><Tag tone="warning" icon="people" label="All reserved" /></TagRow> : null}
                            <TimeStrip
                                from={item.created_at} until={item.expires_at}
                                onExpire={soldOut ? undefined : () => { markExpiredListings().then(() => fetchActiveListings()); }}
                            />

                            <View style={s.counts}>
                                <Count value={item.remaining_portions} label="Unreserved" />
                                <Count value={item.pendingPortions} label="Awaiting pickup" line />
                                <Count value={item.claimedPortions} label="Claimed" line />
                            </View>

                            <View style={s.walkIn}>
                                <View style={{ flex: 1 }}>
                                    <Text style={t.strong}>Walk-in stock</Text>
                                    <Text style={[t.small, { color: C.inkSoft }]}>Sold or added at the counter</Text>
                                </View>
                                <Stepper
                                    label={`walk-in stock, ${item.item_name}`} value={item.remaining_portions}
                                    onLess={() => handleAdjustWalkInStock(item, -1)} onMore={() => handleAdjustWalkInStock(item, 1)}
                                    lessDisabled={isBusy || item.remaining_portions === 0} moreDisabled={isBusy}
                                />
                            </View>
                            <Button kind="outlineDanger" icon="close" label="Close Listing" disabled={isBusy} onPress={() => confirmCloseListing(item)} />
                        </Card>
                    );
                })
            )}
        </VendorPage>
    );
}

function Count({ value, label, line }: { value: number; label: string; line?: boolean }) {
    return (
        <View style={[s.count, line && s.countLine]}>
            <Text style={t.price}>{value}</Text>
            <Text style={[t.small, s.countLabel]}>{label}</Text>
        </View>
    );
}

const s = StyleSheet.create({
    head: { flexDirection: 'row', alignItems: 'flex-start', gap: S.md },
    weight: { color: C.inkSoft, marginBottom: S.md },
    counts: { flexDirection: 'row', marginVertical: S.lg },
    count: { flex: 1, alignItems: 'center', paddingHorizontal: S.xs },
    countLine: { borderLeftWidth: 1, borderLeftColor: C.line },
    countLabel: { color: C.inkSoft, textAlign: 'center' },
    walkIn: { flexDirection: 'row', alignItems: 'center', gap: S.md, borderTopWidth: 1, borderTopColor: C.line, paddingVertical: S.md },
});
