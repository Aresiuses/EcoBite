import React, { useState, useEffect, useCallback } from 'react';
import { rm } from '../../../lib/money';
import { StyleSheet, Text, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { SurplusListing } from '../../../types/database';
import VendorPage, { VendorLoading } from '../components/VendorPage';
import { C, Card, CardLabel, Notice, R, S, StatRow, t } from '../../../ui';

interface ReservationRow {
    listing_id: string;
    portions_reserved: number;
    status: string;
    pickup_deadline: string;
}

const DAYS_OF_WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface DishAnalytics {
    itemName: string;
    occurrences: number;
    totalListed: number;
    totalRescued: number;
    totalUnsold: number;
    unsoldRatePct: number;
    recommendedReductionPct: number;
}

interface DayMetric {
    dayIndex: number;
    dayLabel: string;
    totalListed: number;
    totalRescued: number;
    totalUnsold: number;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Every reservation of these listings. Read in pages, because the database returns at most 1000 rows at a time. */
async function fetchReservations(listingIds: string[]) {
    const rows: ReservationRow[] = [];
    for (let i = 0; i < listingIds.length; i += 100) {
        for (let from = 0; ; ) {
            const { data, error } = await supabase
                .from('reservations')
                .select('listing_id, portions_reserved, status, pickup_deadline')
                .in('listing_id', listingIds.slice(i, i + 100))
                .order('id')
                .range(from, from + 999);
            if (error) return { rows, error };
            rows.push(...data);
            if (data.length < 1000) break;
            from += data.length;
        }
    }
    return { rows, error: null };
}

/** Where the portions of one listing went. */
function countPortions(item: SurplusListing, reservations: ReservationRow[], now: number) {
    let collected = 0;
    let notCollected = 0;
    let waiting = 0;
    reservations.forEach((r) => {
        if (r.status === 'claimed') collected += r.portions_reserved;
        else if (r.status === 'expired') notCollected += r.portions_reserved;
        else if (r.status === 'pending') {
            if (new Date(r.pickup_deadline).getTime() <= now) notCollected += r.portions_reserved;
            else waiting += r.portions_reserved;
        }
    });
    const soldAtCounter = Math.max(0, item.total_portions - item.remaining_portions - collected - notCollected - waiting);
    const isClosed = item.status === 'expired' || item.status === 'cancelled' || new Date(item.expires_at).getTime() <= now;

    return {
        collected, notCollected, soldAtCounter,
        rescued: collected + soldAtCounter,
        unsold: (isClosed ? item.remaining_portions : 0) + notCollected,
    };
}

export default function WasteAnalyticsScreen() {
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null); // so a failed load never looks like zero drops

    // Aggregated Metrics
    const [totalListedPortions, setTotalListedPortions] = useState(0);
    const [totalRescuedPortions, setTotalRescuedPortions] = useState(0);
    const [totalCollected, setTotalCollected] = useState(0);
    const [totalSoldAtCounter, setTotalSoldAtCounter] = useState(0);
    const [totalNotCollected, setTotalNotCollected] = useState(0);
    const [totalRevenueRecovered, setTotalRevenueRecovered] = useState(0);
    const [totalCo2DivertedKg, setTotalCo2DivertedKg] = useState(0);
    const [weeklyStats, setWeeklyStats] = useState<DayMetric[]>([]);
    const [dishBreakdown, setDishBreakdown] = useState<DishAnalytics[]>([]);

    const loadAnalytics = useCallback(async () => {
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

        // Fetch all historical listings for this vendor
        const { data: listings, error } = await supabase
            .from('listings')
            .select('*')
            .eq('vendor_id', vendorData.id)
            .order('created_at', { ascending: false });

        if (error || !listings) {
            setLoadError(error?.message ?? null);
            setLoading(false);
            return;
        }

        const { rows, error: reservationError } = await fetchReservations(listings.map((l) => l.id));
        if (reservationError) {
            setLoadError(reservationError.message);
            setLoading(false);
            return;
        }

        computeMetrics(listings as SurplusListing[], rows);
        setLoadError(null); // only now, so a retry never shows zeros while it loads
        setLoading(false);
    }, []);

    function computeMetrics(listings: SurplusListing[], reservations: ReservationRow[]) {
        const now = Date.now();
        const byListing: Record<string, ReservationRow[]> = {};
        reservations.forEach((r) => (byListing[r.listing_id] ??= []).push(r));

        let listedSum = 0;
        let rescuedSum = 0;
        let collectedSum = 0;
        let soldAtCounterSum = 0;
        let notCollectedSum = 0;
        let revenueSum = 0;
        let co2Sum = 0;
        const emissionFactor = 2.5; // kg CO2e per kg food

        // Initialize 7-day map (Mon -> Sun order for display)
        const dayOrder = [1, 2, 3, 4, 5, 6, 0];
        const dayMap: Record<number, DayMetric> = {};
        dayOrder.forEach((idx) => {
            dayMap[idx] = {
                dayIndex: idx,
                dayLabel: DAYS_OF_WEEK[idx],
                totalListed: 0,
                totalRescued: 0,
                totalUnsold: 0,
            };
        });

        // Group by Dish Name
        const dishMap: Record<
            string,
            { occurrences: number; totalListed: number; totalRescued: number; totalUnsold: number }
        > = {};

        listings.forEach((item) => {
            const { collected, soldAtCounter, notCollected, rescued, unsold } = countPortions(item, byListing[item.id] ?? [], now);

            listedSum += item.total_portions;
            rescuedSum += rescued;
            collectedSum += collected;
            soldAtCounterSum += soldAtCounter;
            notCollectedSum += notCollected;
            revenueSum += rescued * Number(item.discounted_price);
            co2Sum += rescued * Number(item.weight_per_portion_kg) * emissionFactor;

            // Day of week aggregation
            const dayIdx = new Date(item.created_at).getDay();
            if (dayMap[dayIdx]) {
                dayMap[dayIdx].totalListed += item.total_portions;
                dayMap[dayIdx].totalRescued += rescued;
                dayMap[dayIdx].totalUnsold += unsold;
            }

            // Dish aggregation
            const key = item.item_name.trim();
            if (!dishMap[key]) {
                dishMap[key] = { occurrences: 0, totalListed: 0, totalRescued: 0, totalUnsold: 0 };
            }
            dishMap[key].occurrences += 1;
            dishMap[key].totalListed += item.total_portions;
            dishMap[key].totalRescued += rescued;
            dishMap[key].totalUnsold += unsold;
        });

        setTotalListedPortions(listedSum);
        setTotalRescuedPortions(rescuedSum);
        setTotalCollected(collectedSum);
        setTotalSoldAtCounter(soldAtCounterSum);
        setTotalNotCollected(notCollectedSum);
        setTotalRevenueRecovered(revenueSum);
        setTotalCo2DivertedKg(co2Sum);
        setWeeklyStats(dayOrder.map((idx) => dayMap[idx]));

        // Build Dish Breakdown & Actionable Procurement Alerts
        const dishList: DishAnalytics[] = Object.entries(dishMap)
            .map(([itemName, stats]) => {
                const unsoldRate = stats.totalListed > 0 ? (stats.totalUnsold * 100) / stats.totalListed : 0;
                // Advice needs at least 3 drops of the dish and at least 15% unsold
                const recommendedReductionPct = stats.occurrences < 3 || unsoldRate < 15 ? 0 : unsoldRate >= 30 ? 25 : 20;

                return {
                    itemName,
                    ...stats,
                    unsoldRatePct: Math.round(unsoldRate),
                    recommendedReductionPct,
                };
            })
            .sort((a, b) => b.totalListed - a.totalListed);

        setDishBreakdown(dishList);
    }

    useEffect(() => {
        loadAnalytics();
    }, [loadAnalytics]);

    const onRefresh = async () => {
        setRefreshing(true);
        await loadAnalytics();
        setRefreshing(false);
    };

    if (loading) return <VendorLoading />;

    const heading = { title: 'Overproduction Analytics', sub: 'Weekly surplus patterns & batch prep recommendations', refreshing, onRefresh };

    // No numbers under the error: they would be zeros or out of date
    if (loadError) {
        return (
            <VendorPage {...heading}>
                <Notice icon="cloud-offline-outline" tone="danger" live title="Could not load your stats" text={`${loadError}\nTap to try again.`} onPress={loadAnalytics} />
            </VendorPage>
        );
    }

    const maxDayTotal = Math.max(1, ...weeklyStats.map((d) => d.totalListed));
    const topRecommendations = dishBreakdown.filter((d) => d.recommendedReductionPct > 0);
    const barHeight = (n: number) => Math.round((n / maxDayTotal) * CHART);

    return (
        <VendorPage {...heading}>
            <Card style={s.list}>
                <StatRow label="Portions rescued" value={`${totalRescuedPortions}/${totalListedPortions}`} />
                <StatRow label="Collected with EcoBite" value={String(totalCollected)} />
                <StatRow label="Sold at the counter" value={String(totalSoldAtCounter)} />
                <StatRow label="Reserved, not collected" value={String(totalNotCollected)} />
                <StatRow label="Loss recovered" value={rm(totalRevenueRecovered)} />
                <StatRow label="CO₂e prevented" value={`${totalCo2DivertedKg.toFixed(1)} kg`} last />
            </Card>

            <Text style={s.section} accessibilityRole="header">Procurement optimization alerts</Text>
            <Card>
                {topRecommendations.length === 0 ? (
                    <Text style={t.body}>
                        There is not enough data yet. Advice appears when a dish has at least 3 drops and at least 15% of its portions unsold.
                    </Text>
                ) : (
                    <>
                        <CardLabel icon="bulb-outline" label="Actionable procurement insight" />
                        {topRecommendations.map((dish, i) => (
                            <View key={dish.itemName} style={i > 0 && s.advice}>
                                <Text style={t.button}>Reduce {dish.itemName} batch prep by ~{dish.recommendedReductionPct}%</Text>
                                <Text style={t.body}>
                                    Logged as surplus {plural(dish.occurrences, 'time')} ({dish.totalListed} total leftover portions, {dish.unsoldRatePct}% uncollected after closing).
                                </Text>
                            </View>
                        ))}
                    </>
                )}
            </Card>

            <Text style={s.section} accessibilityRole="header">Surplus volume by day of week</Text>
            <Card>
                {/* Rescued is solid and unsold is hollow, so the two differ without colour as well */}
                <View style={s.legend}>
                    <View style={s.legendItem}><View style={[s.swatch, s.rescued]} /><Text style={t.small}>Rescued</Text></View>
                    <View style={s.legendItem}><View style={[s.swatch, s.unsold]} /><Text style={t.small}>Unsold / expired</Text></View>
                </View>
                <View style={s.chart}>
                    {weeklyStats.map((day) => (
                        <View
                            key={day.dayIndex} style={s.day} accessible
                            accessibilityLabel={`${day.dayLabel}: ${day.totalListed} listed, ${day.totalRescued} rescued, ${day.totalUnsold} unsold`}
                        >
                            <Text style={[t.smallStrong, s.total]}>{day.totalListed > 0 ? day.totalListed : ''}</Text>
                            <View style={s.track}>
                                {day.totalUnsold > 0 ? <View style={[s.unsold, { height: barHeight(day.totalUnsold) }]} /> : null}
                                {day.totalRescued > 0 ? <View style={[s.rescued, { height: barHeight(day.totalRescued) }]} /> : null}
                            </View>
                            <Text style={t.small}>{day.dayLabel}</Text>
                        </View>
                    ))}
                </View>
            </Card>

            <Text style={s.section} accessibilityRole="header">Dish overproduction breakdown</Text>
            <Card style={dishBreakdown.length > 0 && s.list}>
                {dishBreakdown.length === 0 ? <Text style={t.body}>No drops yet.</Text> : null}
                {dishBreakdown.map((dish, i) => (
                    <View key={dish.itemName} style={[s.dish, i > 0 && s.line]}>
                        <View style={{ flex: 1 }}>
                            <Text style={t.strong}>{dish.itemName}</Text>
                            <Text style={[t.small, { color: C.inkSoft }]}>
                                {plural(dish.occurrences, 'drop')}, {dish.totalRescued} rescued, {dish.totalUnsold} unsold
                            </Text>
                        </View>
                        <Text style={t.button}>{dish.totalListed} total</Text>
                    </View>
                ))}
            </Card>
        </VendorPage>
    );
}

const CHART = 120; // px, the tallest bar

const s = StyleSheet.create({
    list: { paddingVertical: S.xs },
    section: { ...t.title, marginTop: S.md, marginBottom: S.sm },
    advice: { borderTopWidth: 1, borderTopColor: C.line, marginTop: S.md, paddingTop: S.md },
    legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: S.lg, rowGap: S.xs, marginBottom: S.md },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: S.sm },
    swatch: { width: 14, height: 14 },
    chart: { flexDirection: 'row' },
    day: { flex: 1, alignItems: 'center', gap: S.xs },
    total: { minHeight: 18 }, // keeps the bars level on days without food
    track: { width: 24, height: CHART, borderRadius: R.tag, backgroundColor: C.ground, justifyContent: 'flex-end', overflow: 'hidden' },
    rescued: { backgroundColor: C.leaf },
    unsold: { backgroundColor: C.kunyitTint, borderWidth: 2, borderColor: C.kunyit },
    dish: { flexDirection: 'row', alignItems: 'center', gap: S.md, paddingVertical: S.md },
    line: { borderTopWidth: 1, borderTopColor: C.line },
});
