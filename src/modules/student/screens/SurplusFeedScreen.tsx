// UC-S04: Browse & filter live surplus listings (Supabase Realtime).
// UC-S03: In-app alert when a new drop matching the student's preferences goes live.
// UC-S05: Atomic reservation via reserve_surplus_food RPC -> QR pass.
// Search: find food by dish name, stall, hub or food type.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    View, Text, FlatList, ScrollView, StyleSheet, RefreshControl,
    ActivityIndicator, Alert, TouchableOpacity, Switch, TextInput,
} from 'react-native';
import { supabase } from '../../../lib/supabase';
import Chip from '../components/Chip';
import ListingCard from '../components/ListingCard';
import QrPassModal, { QrPass } from '../components/QrPassModal';
import {
    CAMPUS_HUBS, COLORS, FOOD_CATEGORIES, PICKUP_FILTERS, PRICE_FILTERS, PickupFilter, PriceFilter,
} from '../constants';
import { FeedListing, StudentProfile } from '../types';
import {
    allergenConflicts, extractQrToken, formatPrice, matchesPreferences, meetsDiet, minutesLeft,
} from '../utils';
import {
    useListingExpiry,  CountdownBadge,  safeReserve,  AllergenWarningModal,
} from '../../food-safety';
import DesasiswaTeaser from '../../sustainability/components/DesasiswaTeaser';
import { PayForwardStatus } from '../../membership/types';
import TapauFeedCards from '../../tapau/components/TapauFeedCards';
import { TapauCase, TapauRun } from '../../tapau/types';

const LISTING_SELECT = '*, vendors(stall_name, campus_hub, halal_certified, is_suspended)';

interface Props {
    profile: StudentProfile | null;
    onReserved: () => void; // lets the navigator refresh "My Passes"
    onOpenRanks?: () => void; // v1.1: Desasiswa teaser -> Impact > Ranks
    canReserve?: boolean | null; // v1.2: false = needs a subscription (null = still loading)
    onOpenPlan?: () => void;     // v1.2: open the Plan tab to subscribe
    onOpenPayForward?: () => void; // v1.2: open Plan -> Pay Forward to donate
    expiringVouchers?: { code: string; title: string; expiresAt: string }[]; // v1.2: expire within 2 days
    onOpenVouchers?: () => void;
    payForward?: PayForwardStatus | null; // v1.2: Pay Forward Day banner
    tapauRuns?: TapauRun[]; // v1.3: neighbours collecting food right now
    onTapauChanged?: () => void;
    tapauWaiting?: TapauCase | null; // no-show report to answer
    tapauDebt?: TapauCase | null; // unpaid meal: blocks reserving
    onOpenPasses?: () => void;
    onOfferTapau?: (reservationId: string) => void;
}

export default function SurplusFeedScreen({
    profile, onReserved, onOpenRanks, canReserve = null, onOpenPlan, onOpenPayForward, payForward = null,
    expiringVouchers = [], onOpenVouchers, tapauRuns = [], onTapauChanged, onOfferTapau, tapauWaiting = null, tapauDebt = null, onOpenPasses,
}: Props) {
    const [listings, setListings] = useState<FeedListing[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [reservingId, setReservingId] = useState<string | null>(null);
    const [pass, setPass] = useState<QrPass | null>(null);
    const [passReservationId, setPassReservationId] = useState<string | null>(null);
    const [alertListing, setAlertListing] = useState<FeedListing | null>(null);
    const [, setTick] = useState(0); // re-render every 30s so countdowns + auto-expiry stay fresh
    const [teaserKey, setTeaserKey] = useState(0); // re-load the Desasiswa teaser on pull-to-refresh

    // Search + filters
    const [search, setSearch] = useState('');
    const [price, setPrice] = useState<PriceFilter>('all');
    const [hub, setHub] = useState<string | null>(null);
    const [category, setCategory] = useState<string | null>(null);
    const [pickup, setPickup] = useState<PickupFilter>('any');
    const [myDietOnly, setMyDietOnly] = useState(true);
    const [showFilters, setShowFilters] = useState(false);
// Auto-filters expired listings & triggers DB expire_listings() every 30s
    const nonExpiredListings = useListingExpiry(listings);

    const [safetyModal, setSafetyModal] = useState<{
        visible: boolean;
        mode: 'allergen' | 'dietary';
        items: string[];
        pendingListing?: FeedListing;
    }>({ visible: false, mode: 'allergen', items: [] });

    const profileRef = useRef(profile);
    profileRef.current = profile;

    const fetchListings = useCallback(async () => {
        const { data, error } = await supabase
            .from('listings')
            .select(LISTING_SELECT)
            .eq('status', 'active')
            .gt('remaining_portions', 0)
            .gt('expires_at', new Date().toISOString())
            .order('expires_at', { ascending: true });

        if (error) {
            console.warn('[student] fetch listings failed:', error.message);
        } else {
            setListings((data ?? []) as FeedListing[]);
        }
        setLoading(false);
        setRefreshing(false);
    }, []);

    // Initial load + Realtime subscription
    useEffect(() => {
        fetchListings();

        const channel = supabase
            .channel('student-feed-listings')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'listings' }, async (payload) => {
                // Re-fetch so we always get the vendor join and correct ordering.
                fetchListings();

                // UC-S03: new drop alert if it matches the student's preferences
                if (payload.eventType === 'INSERT' && profileRef.current?.notify_new_drops !== false) {
                    const { data } = await supabase
                        .from('listings')
                        .select(LISTING_SELECT)
                        .eq('id', (payload.new as { id: string }).id)
                        .single();
                    if (data && matchesPreferences(data as FeedListing, profileRef.current)) {
                        setAlertListing(data as FeedListing);
                    }
                }
            })
            .subscribe();

        const timer = setInterval(() => setTick((t) => t + 1), 30000);

        return () => {
            supabase.removeChannel(channel);
            clearInterval(timer);
        };
    }, [fetchListings]);

    // Auto-hide the alert banner after 8s
    useEffect(() => {
        if (!alertListing) return;
        const t = setTimeout(() => setAlertListing(null), 8000);
        return () => clearTimeout(t);
    }, [alertListing]);

    const visible = useMemo(() => {
        const q = search.trim().toLowerCase();
        return nonExpiredListings.filter((l) => {
            if (q) {
                const haystack = [
                    l.item_name, l.vendors?.stall_name, l.vendors?.campus_hub, l.food_category,
                    ...(l.food_categories ?? []),
                ].filter(Boolean).join(' ').toLowerCase();
                if (!haystack.includes(q)) return false;
            }
            if (minutesLeft(l.expires_at) < 0) return false; // client-side auto-expiry
            if (l.vendors?.is_suspended) return false; // suspended stalls can't take reservations, so hide them
            if (l.remaining_portions <= 0) return false;
            if (price === 'free' && l.discounted_price > 0) return false;
            if (price === 'discounted' && l.discounted_price <= 0) return false;
            if (hub && l.vendors?.campus_hub !== hub) return false;
            if (category && !(l.food_categories?.length ? l.food_categories : [l.food_category]).includes(category)) return false;
            if (pickup !== 'any' && minutesLeft(l.expires_at) < Number(pickup)) return false;
            if (myDietOnly && !meetsDiet(l, profile)) return false;
            return true;
        });
    }, [nonExpiredListings, search, price, hub, category, pickup, myDietOnly, profile]);

    function confirmReserve(listing: FeedListing) {
        // v1.3: an unpaid tapau meal blocks reserving (the database enforces this too)
        if (tapauDebt) {
            Alert.alert(
                `Pay ${tapauDebt.other_name} back first`,
                `You owe RM${Number(tapauDebt.amount).toFixed(2)} for a meal they collected for you. See the Pass tab for when you can reserve again.`,
                [{ text: 'Not now', style: 'cancel' }, ...(onOpenPasses ? [{ text: 'Open Pass tab', onPress: onOpenPasses }] : [])]
            );
            return;
        }
        // v1.2: reserving needs an active subscription (the database enforces this too)
        if (canReserve === false) {
            Alert.alert(
                'Subscribe to reserve',
                'Reserving surplus food needs an EcoBite subscription: RM1 a month or RM10 a year. Browsing stays free.',
                [
                    { text: 'Not now', style: 'cancel' },
                    ...(onOpenPlan ? [{ text: 'See plans', onPress: onOpenPlan }] : []),
                ]
            );
            return;
        }
        const price = Number(listing.discounted_price);
        const covered = !!payForward?.is_promo_day && price > 0 && payForward.balance >= price;
        const priceLine = covered
            ? `💚 Pay Forward Day: this ${formatPrice(price)} meal should be covered by donations (while the pool lasts)`
            : `${formatPrice(listing.discounted_price)} · pay at the counter`;
        const body = `${listing.item_name} at ${listing.vendors?.stall_name ?? 'vendor'}\n${priceLine}\n\nYou'll have up to 15 minutes to collect it.`;

        Alert.alert('Reserve 1 portion?', body, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Reserve', onPress: () => reserve(listing, false) },
        ]);
    }

    async function reserve(listing: FeedListing, acknowledgeDietary = false) {
        if (!profile) return;
        setReservingId(listing.id);

        const result = await safeReserve(listing.id, profile.id, 1, { acknowledgeDietary });

        if (!result.ok) {
            setReservingId(null);
            if (result.reason === 'allergen') {
                setSafetyModal({ visible: true, mode: 'allergen', items: result.conflicts });
                return;
            }
            if (result.reason === 'dietary') {
                setSafetyModal({
                    visible: true,
                    mode: 'dietary',
                    items: result.mismatches,
                    pendingListing: listing,
                });
                return;
            }
            Alert.alert('Could not reserve', result.message);
            fetchListings();
            return;
        }

        const data = result.data;
        const token = extractQrToken(data);
        const reservationId = (data as { reservation_id?: string } | null)?.reservation_id;
        let pickupDeadline = new Date(
            Math.min(new Date(listing.expires_at).getTime(), Date.now() + 15 * 60000)
        ).toISOString();
        if (reservationId) {
            const { data: row } = await supabase
                .from('reservations')
                .select('pickup_deadline')
                .eq('id', reservationId)
                .maybeSingle();
            if (row?.pickup_deadline) pickupDeadline = row.pickup_deadline;
        }

        // v1.2: was this reservation covered by the Pay Forward pool?
        let coveredAmount = 0;
        if (reservationId) {
            const { data: cov } = await supabase
                .from('payforward_coverage')
                .select('amount')
                .eq('reservation_id', reservationId)
                .maybeSingle();
            coveredAmount = Number(cov?.amount ?? 0);
        }
        if (coveredAmount > 0) {
            Alert.alert('Covered by Pay Forward 💚', `This meal (RM${coveredAmount.toFixed(2)}) is paid for by Pay Forward donations. Pay RM0 at the counter.`);
        }

        setReservingId(null);
        setListings((prev) =>
            prev.map((l) => (l.id === listing.id ? { ...l, remaining_portions: l.remaining_portions - 1 } : l))
        );
        onReserved();

        if (!token) {
            Alert.alert('Reserved!', 'Your pass is in the "My Passes" tab.');
            return;
        }

        setPassReservationId(reservationId ?? null);
        setPass({
            qrToken: token,
            itemName: listing.item_name,
            stallName: listing.vendors?.stall_name ?? 'Vendor',
            hub: listing.vendors?.campus_hub ?? '',
            expiresAt: pickupDeadline,
        });
    }

    const activeFilterCount =
        (price !== 'all' ? 1 : 0) + (hub ? 1 : 0) + (category ? 1 : 0) + (pickup !== 'any' ? 1 : 0);

    return (
        <View style={styles.container}>
            {alertListing ? (
                <TouchableOpacity style={styles.alert} onPress={() => setAlertListing(null)}>
                    <Text style={styles.alertTitle}>🔔 New surplus drop near you</Text>
                    <Text style={styles.alertBody}>
                        {alertListing.item_name} at {alertListing.vendors?.campus_hub},{' '}
                        {formatPrice(alertListing.discounted_price)}, collect before{' '}
                        {new Date(alertListing.expires_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                </TouchableOpacity>
            ) : null}

            <View style={styles.searchBox}>
                <Text style={styles.searchIcon}>🔍</Text>
                <TextInput
                    style={styles.searchInput}
                    placeholder="Search food, stall or cafeteria…"
                    placeholderTextColor={COLORS.muted}
                    value={search}
                    onChangeText={setSearch}
                    autoCorrect={false}
                    returnKeyType="search"
                />
                {search ? (
                    <TouchableOpacity onPress={() => setSearch('')} hitSlop={10}>
                        <Text style={styles.searchClear}>✕</Text>
                    </TouchableOpacity>
                ) : null}
            </View>

            <View style={styles.filterHeader}>
                <View style={styles.priceRow}>
                    {PRICE_FILTERS.map((p) => (
                        <Chip
                            key={p}
                            label={p === 'all' ? 'All' : p === 'free' ? 'Free' : 'Discounted'}
                            active={price === p}
                            onPress={() => setPrice(p)}
                        />
                    ))}
                </View>
                <TouchableOpacity onPress={() => setShowFilters(!showFilters)}>
                    <Text style={styles.moreFilters}>
                        Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''} {showFilters ? '▲' : '▼'}
                    </Text>
                </TouchableOpacity>
            </View>

            {showFilters ? (
                <ScrollView style={styles.filterPanel} contentContainerStyle={{ paddingBottom: 8 }}>
                    <Text style={styles.filterLabel}>Campus hub</Text>
                    <View style={styles.wrap}>
                        <Chip label="Any" active={!hub} onPress={() => setHub(null)} />
                        {CAMPUS_HUBS.map((h) => (
                            <Chip key={h} label={h.replace('Cafeteria ', '')} active={hub === h} onPress={() => setHub(h)} />
                        ))}
                    </View>
                    <Text style={styles.filterLabel}>Food type</Text>
                    <View style={styles.wrap}>
                        <Chip label="Any" active={!category} onPress={() => setCategory(null)} />
                        {FOOD_CATEGORIES.map((c) => (
                            <Chip key={c} label={c} active={category === c} onPress={() => setCategory(c)} />
                        ))}
                    </View>
                    <Text style={styles.filterLabel}>Time left to pick up</Text>
                    <View style={styles.wrap}>
                        {PICKUP_FILTERS.map((p) => (
                            <Chip
                                key={p}
                                label={p === 'any' ? 'Any' : `${p}+ min`}
                                active={pickup === p}
                                onPress={() => setPickup(p)}
                            />
                        ))}
                    </View>
                    <View style={styles.switchRow}>
                        <Text style={styles.filterLabel}>Only show food that fits my diet</Text>
                        <Switch
                            value={myDietOnly}
                            onValueChange={setMyDietOnly}
                            trackColor={{ true: COLORS.green, false: COLORS.border }}
                        />
                    </View>
                </ScrollView>
            ) : null}

            {loading ? (
                <ActivityIndicator style={{ marginTop: 40 }} color={COLORS.green} />
            ) : (
                <FlatList
                    data={visible}
                    keyExtractor={(l) => l.id}
                    contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={() => {
                                setRefreshing(true);
                                setTeaserKey((k) => k + 1);
                                onTapauChanged?.();
                                fetchListings();
                            }}
                        />
                    }
                    ListHeaderComponent={
                        <View>
                            {expiringVouchers.length > 0 ? (
                                <TouchableOpacity style={styles.expBanner} onPress={onOpenVouchers} disabled={!onOpenVouchers} activeOpacity={0.85}>
                                    <Text style={styles.expTitle}>
                                        ⏰ {expiringVouchers.length === 1
                                            ? `${expiringVouchers[0].title} expires ${expiryWords(expiringVouchers[0].expiresAt)}`
                                            : `${expiringVouchers.length} vouchers expire soon`}
                                    </Text>
                                    <Text style={styles.expBody}>Use it as soon as possible. Tap to show the QR.</Text>
                                </TouchableOpacity>
                            ) : null}
                            {canReserve === false ? (
                                <TouchableOpacity style={styles.subBanner} onPress={onOpenPlan} disabled={!onOpenPlan}>
                                    <Text style={styles.subTitle}>🔒 Subscribe to reserve food</Text>
                                    <Text style={styles.subBody}>RM1/month or RM10/year. Tap to see plans.</Text>
                                </TouchableOpacity>
                            ) : null}
                            <TapauFeedCards
                                runs={tapauRuns}
                                waiting={tapauWaiting}
                                debt={tapauDebt}
                                onOpenPasses={onOpenPasses}
                                studentId={profile?.id ?? null}
                                canReserve={canReserve}
                                onOpenPlan={onOpenPlan}
                                onJoined={() => {
                                    onTapauChanged?.();
                                    onReserved();
                                    fetchListings();
                                }}
                            />
                            {payForward ? (
                                // v1.2: always-visible Pay Forward card -> Plan > Pay Forward
                                <TouchableOpacity style={styles.pfBanner} onPress={onOpenPayForward} disabled={!onOpenPayForward} activeOpacity={0.85}>
                                    <View style={styles.pfRow}>
                                        <Text style={styles.pfTitle}>
                                            {payForward.is_promo_day ? '💚 Pay Forward Day!' : '💚 Pay Forward'}
                                        </Text>
                                        <Text style={styles.pfChevron}>›</Text>
                                    </View>
                                    <Text style={styles.pfBody}>
                                        {payForward.is_promo_day
                                            ? `Paid meals you reserve today are covered by donations while the pool lasts (RM${payForward.balance.toFixed(2)} left). Tap to add more.`
                                            : `RM${payForward.balance.toFixed(2)} in the pool for ${formatPayForwardDay(payForward.promo_date)}. Tap to donate a meal for another student.`}
                                    </Text>
                                </TouchableOpacity>
                            ) : null}
                            {onOpenRanks ? (
                                <DesasiswaTeaser
                                    myDesasiswa={profile?.desasiswa ?? null}
                                    refreshKey={teaserKey}
                                    onPress={onOpenRanks}
                                />
                            ) : null}
                        </View>
                    }
                    ListEmptyComponent={
                        <View style={styles.empty}>
                            <Text style={styles.emptyEmoji}>🍃</Text>
                            <Text style={styles.emptyTitle}>
                                {search ? `No results for "${search}"` : 'No surplus right now'}
                            </Text>
                            <Text style={styles.emptyText}>
                                {search
                                    ? 'Try a different word, or clear the search to see everything.'
                                    : 'New drops appear here instantly. Try clearing filters or check back near closing time.'}
                            </Text>
                        </View>
                    }
                    renderItem={({ item }) => (
                        <ListingCard
                            listing={item}
                            conflicts={allergenConflicts(item, profile)}
                            reserving={reservingId === item.id}
                            onReserve={() => confirmReserve(item)}
                        />
                    )}
                />
            )}

            <QrPassModal
                pass={pass}
                onClose={() => setPass(null)}
                onTapau={onOfferTapau && passReservationId ? () => {
                    setPass(null);
                    onOfferTapau(passReservationId);
                } : undefined}
            />
            <AllergenWarningModal
                visible={safetyModal.visible}
                mode={safetyModal.mode}
                items={safetyModal.items}
                onClose={() => setSafetyModal((s) => ({ ...s, visible: false }))}
                onConfirm={
                    safetyModal.mode === 'dietary' && safetyModal.pendingListing
                        ? () => {
                            const target = safetyModal.pendingListing!;
                            setSafetyModal((s) => ({ ...s, visible: false }));
                            reserve(target, true);
                        }
                        : undefined
                }
            />
        </View>
    );
}

/** "in 2 days", "tomorrow", "today" for a voucher expiry time. */
function expiryWords(iso: string): string {
    const hours = (new Date(iso).getTime() - Date.now()) / 3_600_000;
    if (hours <= 12) return 'today';
    if (hours <= 36) return 'tomorrow';
    return 'in 2 days';
}

/** "2026-12-31" -> "Pay Forward Day (Thu, 31 Dec)" without time-zone shifts. */
function formatPayForwardDay(ymd: string): string {
    const [y, m, d] = ymd.split('-').map(Number);
    const label = new Date(y, m - 1, d).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
    return `Pay Forward Day (${label})`;
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bg },
    alert: { backgroundColor: COLORS.green, margin: 12, marginBottom: 0, borderRadius: 10, padding: 12 },
    alertTitle: { color: '#fff', fontWeight: '800', fontSize: 14 },
    pfBanner: { backgroundColor: '#db2777', borderRadius: 12, padding: 12, marginBottom: 12 },
    expBanner: { backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fecaca', borderRadius: 12, padding: 12, marginBottom: 12 },
    expTitle: { color: '#b91c1c', fontWeight: '800', fontSize: 14 },
    expBody: { color: '#7f1d1d', fontSize: 12, marginTop: 2 },
    pfRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    pfTitle: { color: '#fff', fontWeight: '800', fontSize: 14 },
    pfChevron: { color: '#fff', fontSize: 22, fontWeight: '700', lineHeight: 22 },
    pfBody: { color: '#fce7f3', fontSize: 12, marginTop: 2 },
    subBanner: { backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a', borderRadius: 12, padding: 12, marginBottom: 12 },
    subTitle: { color: '#b45309', fontWeight: '800', fontSize: 14 },
    subBody: { color: '#92400e', fontSize: 12, marginTop: 2 },
    alertBody: { color: '#fff', fontSize: 13, marginTop: 2 },
    searchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: COLORS.card,
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 12,
        marginHorizontal: 16,
        marginTop: 12,
        paddingHorizontal: 12,
    },
    searchIcon: { fontSize: 14, marginRight: 6 },
    searchInput: { flex: 1, paddingVertical: 10, fontSize: 15, color: COLORS.text },
    searchClear: { fontSize: 15, color: COLORS.muted, fontWeight: '700', paddingLeft: 8 },
    filterHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingTop: 12,
    },
    priceRow: { flexDirection: 'row', flexWrap: 'wrap', flex: 1 },
    moreFilters: { color: COLORS.green, fontWeight: '700', fontSize: 13, marginBottom: 6 },
    filterPanel: {
        maxHeight: 300,
        marginHorizontal: 16,
        backgroundColor: COLORS.card,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: COLORS.border,
        padding: 12,
    },
    filterLabel: { fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 6, marginTop: 4 },
    wrap: { flexDirection: 'row', flexWrap: 'wrap' },
    switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
    empty: { alignItems: 'center', marginTop: 60, paddingHorizontal: 30 },
    emptyEmoji: { fontSize: 40 },
    emptyTitle: { fontSize: 17, fontWeight: '700', color: COLORS.text, marginTop: 8 },
    emptyText: { fontSize: 13, color: COLORS.muted, textAlign: 'center', marginTop: 4 },
});
