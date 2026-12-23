// UC-S04: Browse & filter live surplus listings (Supabase Realtime).
// UC-S03: In-app alert when a new drop matching the student's preferences goes live.
// UC-S05: Atomic reservation via reserve_surplus_food RPC -> QR pass.
// Search: find food by dish name, stall, hub or food type.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, FlatList, StyleSheet, RefreshControl, Alert, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import CampusRow from '../components/CampusRow';
import ListingCard from '../components/ListingCard';
import PayForwardCard from '../components/PayForwardCard';
import QrPassModal, { QrPass } from '../components/QrPassModal';
import {
    CAMPUS_HUBS, FOOD_CATEGORIES, PICKUP_FILTERS, PRICE_FILTERS, PickupFilter, PriceFilter,
} from '../constants';
import { FeedListing, StudentProfile } from '../types';
import {
    allergenConflicts, extractQrToken, formatPrice, matchesPreferences, meetsDiet, minutesLeft,
} from '../utils';
import {
    useListingExpiry, safeReserve, AllergenWarningModal,
} from '../../food-safety';
import DesasiswaTeaser from '../../sustainability/components/DesasiswaTeaser';
import { useDesasiswaRace } from '../../sustainability/useDesasiswaRace';
import { PayForwardStatus } from '../../membership/types';
import TapauFeedCards from '../../tapau/components/TapauFeedCards';
import { when } from '../../tapau/codes';
import { TapauCase, TapauRun, TapauStanding } from '../../tapau/types';
import { Button, C, Chip, ChipRow, EmptyState, Field, LoadingCards, Notice, S, Sheet, SwitchRow, page, t } from '../../../ui';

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
    tapauStanding?: TapauStanding | null; // suspended, or waiting after a missed handover
    onOpenPasses?: () => void;
    onOfferTapau?: (reservationId: string) => void;
}

export default function SurplusFeedScreen({
    profile, onReserved, onOpenRanks, canReserve = null, onOpenPlan, onOpenPayForward, payForward = null,
    expiringVouchers = [], onOpenVouchers, tapauRuns = [], onTapauChanged, onOfferTapau, tapauWaiting = null, tapauDebt = null, tapauStanding = null, onOpenPasses,
}: Props) {
    const [listings, setListings] = useState<FeedListing[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [reservingId, setReservingId] = useState<string | null>(null);
    const [pass, setPass] = useState<QrPass | null>(null);
    const [passReservationId, setPassReservationId] = useState<string | null>(null);
    const [alertListing, setAlertListing] = useState<FeedListing | null>(null);
    const [, setTick] = useState(0); // re-render every 30s so countdowns + auto-expiry stay fresh
    const [teaserKey, setTeaserKey] = useState(0); // re-load the Desasiswa race on pull-to-refresh
    const race = useDesasiswaRace(teaserKey);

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

    // Why reserving is blocked, in the order the database checks it (tapau_check_allowed): suspended, unpaid meal,
    // waiting period. While a meal is unpaid the days have not started, so no date is shown then.
    const suspended = !!tapauStanding?.suspended;
    const until = tapauStanding?.no_reserve_until ?? null;
    const waitingUntil = !suspended && !tapauDebt && until && new Date(until).getTime() > Date.now() ? until : null;
    const blocked = suspended || !!tapauDebt || !!waitingUntil;

    function explainBlocked() {
        const buttons = [{ text: 'Not now', style: 'cancel' as const }, ...(onOpenPasses ? [{ text: 'Open Pass tab', onPress: onOpenPasses }] : [])];
        if (suspended) {
            Alert.alert('Your account is suspended', "You can't reserve food after repeated missed Tapau Buddy handovers. You can send an appeal in the Pass tab.", buttons);
        } else if (tapauDebt) {
            Alert.alert(
                `Pay ${tapauDebt.other_name} back first`,
                `You owe RM${Number(tapauDebt.amount).toFixed(2)} for a meal they collected for you. See the Pass tab for when you can reserve again.`,
                buttons
            );
        } else if (waitingUntil) {
            Alert.alert(`You can reserve again on ${when(waitingUntil)}`, "You missed a Tapau Buddy handover, so you can't reserve food until then.", buttons);
        }
    }

    function confirmReserve(listing: FeedListing) {
        // v1.3: a missed tapau handover can block reserving (the database enforces this too)
        if (blocked) {
            explainBlocked();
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

    const payForwardCard = payForward ? <PayForwardCard status={payForward} onPress={onOpenPayForward} /> : null;

    return (
        <View style={styles.container}>
            <View style={styles.top}>
                {alertListing ? (
                    <Notice
                        icon="notifications" tone="ink" live onPress={() => setAlertListing(null)}
                        title="New surplus drop near you"
                        text={`${alertListing.item_name} at ${alertListing.vendors?.campus_hub}, ${formatPrice(alertListing.discounted_price)}, collect before ${new Date(alertListing.expires_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
                    />
                ) : null}

                <Field
                    icon="search"
                    accessibilityLabel="Search food, stall or cafeteria"
                    placeholder="Search food, stall or cafeteria…"
                    value={search}
                    onChangeText={setSearch}
                    autoCorrect={false}
                    returnKeyType="search"
                    right={search ? (
                        <Pressable style={styles.clear} onPress={() => setSearch('')} accessibilityRole="button" accessibilityLabel="Clear search">
                            <Ionicons name="close" size={22} color={C.ink} />
                        </Pressable>
                    ) : null}
                />

                <View style={styles.filters}>
                    <ChipRow>
                        {PRICE_FILTERS.map((p) => (
                            <Chip
                                key={p}
                                label={p === 'all' ? 'All' : p === 'free' ? 'Free' : 'Discounted'}
                                active={price === p}
                                onPress={() => setPrice(p)}
                            />
                        ))}
                    </ChipRow>
                    <Button
                        kind="quiet" icon="options-outline"
                        label={`Filters${activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}`}
                        onPress={() => setShowFilters(true)}
                    />
                </View>
            </View>

            <Sheet visible={showFilters} onClose={() => setShowFilters(false)}>
                <Text style={t.title} accessibilityRole="header">Filters</Text>
                <Text style={styles.filterLabel}>Campus hub</Text>
                <ChipRow>
                    <Chip label="Any" active={!hub} onPress={() => setHub(null)} />
                    {CAMPUS_HUBS.map((h) => (
                        <Chip key={h} label={h.replace('Cafeteria ', '')} active={hub === h} onPress={() => setHub(h)} />
                    ))}
                </ChipRow>
                <Text style={styles.filterLabel}>Food type</Text>
                <ChipRow>
                    <Chip label="Any" active={!category} onPress={() => setCategory(null)} />
                    {FOOD_CATEGORIES.map((c) => (
                        <Chip key={c} label={c} active={category === c} onPress={() => setCategory(c)} />
                    ))}
                </ChipRow>
                <Text style={styles.filterLabel}>Time left to pick up</Text>
                <ChipRow>
                    {PICKUP_FILTERS.map((p) => (
                        <Chip
                            key={p}
                            label={p === 'any' ? 'Any' : `${p}+ min`}
                            active={pickup === p}
                            onPress={() => setPickup(p)}
                        />
                    ))}
                </ChipRow>
                <View style={{ marginVertical: S.lg }}>
                    <SwitchRow label="Only show food that fits my diet" value={myDietOnly} onChange={setMyDietOnly} />
                </View>
                <Button label="Done" onPress={() => setShowFilters(false)} />
            </Sheet>

            {loading ? (
                <View style={styles.list}><LoadingCards /></View>
            ) : (
                <FlatList
                    data={visible}
                    keyExtractor={(l) => l.id}
                    contentContainerStyle={styles.list}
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
                            {suspended || waitingUntil ? (
                                <Notice
                                    icon={suspended ? 'ban-outline' : 'time-outline'} tone="danger" onPress={onOpenPasses}
                                    title={waitingUntil ? `You can reserve again on ${when(waitingUntil)}` : 'Your account is suspended'}
                                    text={waitingUntil
                                        ? 'You missed a Tapau Buddy handover. Tap to see why in the Pass tab.'
                                        : "You can't reserve food. Tap to send an appeal in the Pass tab."}
                                />
                            ) : null}
                            <CampusRow
                                race={race}
                                myDesasiswa={profile?.desasiswa ?? null}
                                onOpenRanks={onOpenRanks}
                                onOpenPayForward={onOpenPayForward}
                            />
                            {expiringVouchers.length > 0 ? (
                                <Notice
                                    icon="alarm-outline" tone="warning" onPress={onOpenVouchers}
                                    title={expiringVouchers.length === 1
                                        ? `${expiringVouchers[0].title} expires ${expiryWords(expiringVouchers[0].expiresAt)}`
                                        : `${expiringVouchers.length} vouchers expire soon`}
                                    text="Use it as soon as possible. Tap to show the QR."
                                />
                            ) : null}
                            {canReserve === false ? (
                                <Notice
                                    icon="lock-closed-outline" onPress={onOpenPlan}
                                    title="Subscribe to reserve food"
                                    text="RM1/month or RM10/year. Tap to see plans."
                                />
                            ) : null}
                            <TapauFeedCards
                                runs={tapauRuns}
                                waiting={tapauWaiting}
                                debt={tapauDebt}
                                onOpenPasses={onOpenPasses}
                                onBlocked={blocked ? explainBlocked : undefined}
                                studentId={profile?.id ?? null}
                                canReserve={canReserve}
                                onOpenPlan={onOpenPlan}
                                onJoined={() => {
                                    onTapauChanged?.();
                                    onReserved();
                                    fetchListings();
                                }}
                            />
                            {payForward?.is_promo_day ? payForwardCard : null}
                        </View>
                    }
                    ListFooterComponent={
                        <View>
                            {payForward?.is_promo_day ? null : payForwardCard}
                            {onOpenRanks ? (
                                <DesasiswaTeaser race={race} myDesasiswa={profile?.desasiswa ?? null} onPress={onOpenRanks} />
                            ) : null}
                        </View>
                    }
                    ListEmptyComponent={
                        <EmptyState
                            title={search ? `No results for "${search}"` : 'No surplus right now'}
                            text={search
                                ? 'Try a different word, or clear the search to see everything.'
                                : 'New drops appear here instantly. Try clearing filters or check back near closing time.'}
                        />
                    }
                    renderItem={({ item }) => (
                        <ListingCard
                            listing={item}
                            conflicts={allergenConflicts(item, profile)}
                            reserving={reservingId === item.id}
                            unavailable={blocked}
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

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: C.ground },
    top: { ...page, paddingHorizontal: S.lg, paddingTop: S.xs },
    clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    filters: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', marginVertical: S.sm },
    filterLabel: { ...StyleSheet.flatten(t.strong), marginTop: S.lg, marginBottom: S.sm },
    list: { ...page, paddingHorizontal: S.lg, paddingTop: S.xs, paddingBottom: S.xl },
});
