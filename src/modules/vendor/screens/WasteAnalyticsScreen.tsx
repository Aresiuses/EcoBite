import React, { useState, useEffect, useCallback } from 'react';
import { rm } from '../../../lib/money';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { Vendor, SurplusListing } from '../../../types/database';
import VendorPage, { VendorLoading } from '../components/VendorPage';
import { Button, C, Card, CardLabel, Notice, R, S, StatRow, t } from '../../../ui';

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

export default function WasteAnalyticsScreen() {
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null); // so a failed load never looks like zero drops
    const [seeding, setSeeding] = useState(false);
    const [vendor, setVendor] = useState<Vendor | null>(null);

    // Aggregated Metrics
    const [totalListedPortions, setTotalListedPortions] = useState(0);
    const [totalRescuedPortions, setTotalRescuedPortions] = useState(0);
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
        setVendor(vendorData);

        // Fetch all historical listings for this vendor
        const { data: listings, error } = await supabase
            .from('listings')
            .select('*')
            .eq('vendor_id', vendorData.id)
            .order('created_at', { ascending: false });

        setLoadError(error?.message ?? null);
        if (error || !listings) {
            setLoading(false);
            return;
        }

        computeMetrics(listings as SurplusListing[]);
        setLoading(false);
    }, []);

    function computeMetrics(listings: SurplusListing[]) {
        let listedSum = 0;
        let rescuedSum = 0;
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
            const isClosed =
                item.status === 'expired' ||
                item.status === 'cancelled' ||
                new Date(item.expires_at).getTime() <= Date.now();

            const unsold = isClosed ? item.remaining_portions : 0;
            const rescued = Math.max(0, item.total_portions - item.remaining_portions);

            listedSum += item.total_portions;
            rescuedSum += rescued;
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
        setTotalRevenueRecovered(revenueSum);
        setTotalCo2DivertedKg(co2Sum);
        setWeeklyStats(dayOrder.map((idx) => dayMap[idx]));

        // Build Dish Breakdown & Actionable Procurement Alerts
        const dishList: DishAnalytics[] = Object.entries(dishMap)
            .map(([itemName, stats]) => {
                const unsoldRatePct =
                    stats.totalListed > 0 ? Math.round((stats.totalUnsold / stats.totalListed) * 100) : 0;
                // Recommend 15% - 25% batch reduction when chronic surplus occurs
                const recommendedReductionPct =
                    unsoldRatePct >= 30 ? 25 : unsoldRatePct >= 15 ? 20 : stats.totalListed >= 8 ? 15 : 0;

                return {
                    itemName,
                    ...stats,
                    unsoldRatePct,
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

    // Optional helper for demo/testing so charts populate with multi-day history
    async function handleSeedSampleHistory() {
        if (!vendor) {
            Alert.alert('Profile Required', 'Save your Stall Profile first.');
            return;
        }

        setSeeding(true);
        const now = Date.now();
        const dayMs = 24 * 60 * 60 * 1000;

        const sampleRows = [
            {
                vendor_id: vendor.id,
                item_name: 'Ayam Masak Merah + Rice',
                food_category: 'chicken',
                weight_per_portion_kg: 0.4,
                total_portions: 12,
                remaining_portions: 3, // 9 rescued, 3 unsold
                discounted_price: 2.5,
                dietary_tags: ['Halal'],
                allergens: [],
                safety_checklist_passed: true,
                expires_at: new Date(now - 1 * dayMs + 3600000).toISOString(),
                status: 'expired',
                created_at: new Date(now - 1 * dayMs).toISOString(),
            },
            {
                vendor_id: vendor.id,
                item_name: 'Ayam Masak Merah + Rice',
                food_category: 'chicken',
                weight_per_portion_kg: 0.4,
                total_portions: 10,
                remaining_portions: 2, // 8 rescued, 2 unsold
                discounted_price: 2.5,
                dietary_tags: ['Halal'],
                allergens: [],
                safety_checklist_passed: true,
                expires_at: new Date(now - 3 * dayMs + 3600000).toISOString(),
                status: 'expired',
                created_at: new Date(now - 3 * dayMs).toISOString(),
            },
            {
                vendor_id: vendor.id,
                item_name: 'Nasi Lemak Telur Mata',
                food_category: 'rice',
                weight_per_portion_kg: 0.3,
                total_portions: 8,
                remaining_portions: 0, // 100% rescued
                discounted_price: 1.5,
                dietary_tags: ['Halal'],
                allergens: ['Eggs'],
                safety_checklist_passed: true,
                expires_at: new Date(now - 2 * dayMs + 3600000).toISOString(),
                status: 'sold_out',
                created_at: new Date(now - 2 * dayMs).toISOString(),
            },
            {
                vendor_id: vendor.id,
                item_name: 'Sayur Campur & Tofu',
                food_category: 'vegetables',
                weight_per_portion_kg: 0.25,
                total_portions: 6,
                remaining_portions: 2,
                discounted_price: 1.0,
                dietary_tags: ['Halal'],
                allergens: ['Soy'],
                safety_checklist_passed: true,
                expires_at: new Date(now - 4 * dayMs + 3600000).toISOString(),
                status: 'expired',
                created_at: new Date(now - 4 * dayMs).toISOString(),
            },
        ];

        const { error } = await supabase.from('listings').insert(sampleRows);
        setSeeding(false);

        if (error) {
            Alert.alert('Seed Failed', error.message);
        } else {
            await loadAnalytics();
            Alert.alert('Sample Data Added', '4 historical surplus records added for analytics demo.');
        }
    }

    if (loading) return <VendorLoading />;

    const maxDayTotal = Math.max(1, ...weeklyStats.map((d) => d.totalListed));
    const topRecommendations = dishBreakdown.filter((d) => d.recommendedReductionPct > 0);
    const barHeight = (n: number) => Math.round((n / maxDayTotal) * CHART);

    return (
        <VendorPage
            title="Overproduction Analytics" sub="Weekly surplus patterns & batch prep recommendations"
            refreshing={refreshing} onRefresh={onRefresh}
        >
            {loadError ? (
                <Notice icon="cloud-offline-outline" tone="danger" live title="Could not load your stats" text={`${loadError}\nTap to try again.`} onPress={loadAnalytics} />
            ) : null}

            <Card style={s.list}>
                <StatRow label="Portions rescued" value={`${totalRescuedPortions}/${totalListedPortions}`} />
                <StatRow label="Loss recovered" value={rm(totalRevenueRecovered)} />
                <StatRow label="CO₂e prevented" value={`${totalCo2DivertedKg.toFixed(1)} kg`} last />
            </Card>

            <Text style={s.section} accessibilityRole="header">Procurement optimization alerts</Text>
            <Card>
                {topRecommendations.length === 0 ? (
                    <Text style={t.body}>
                        No chronic overproduction alerts yet. Publish surplus drops across multiple days (or tap "+ Demo Data") to generate batch recommendations.
                    </Text>
                ) : (
                    <>
                        <CardLabel icon="bulb-outline" label="Actionable procurement insight" />
                        {topRecommendations.map((dish, i) => (
                            <View key={dish.itemName} style={i > 0 && s.advice}>
                                <Text style={t.button}>Reduce {dish.itemName} batch prep by ~{dish.recommendedReductionPct}%</Text>
                                <Text style={t.body}>
                                    Logged as surplus {dish.occurrences} time(s) ({dish.totalListed} total leftover portions, {dish.unsoldRatePct}% uncollected after closing).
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
                                {dish.occurrences} drop(s), {dish.totalRescued} rescued, {dish.totalUnsold} expired
                            </Text>
                        </View>
                        <Text style={t.button}>{dish.totalListed} total</Text>
                    </View>
                ))}
            </Card>

            <Button kind="outline" icon="add" label="Demo Data" onPress={handleSeedSampleHistory} loading={seeding} />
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
