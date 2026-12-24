import React, { useState, useEffect, useCallback } from 'react';
import { rm } from '../../../lib/money';
import {
    View, Text, TouchableOpacity, ScrollView, StyleSheet,
    ActivityIndicator, Alert, RefreshControl
} from 'react-native';
import { supabase } from '../../../lib/supabase';
import { Vendor, SurplusListing } from '../../../types/database';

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

    if (loading) return <ActivityIndicator style={{ flex: 1 }} size="large" color="#16a34a" />;

    const maxDayTotal = Math.max(1, ...weeklyStats.map((d) => d.totalListed));
    const topRecommendations = dishBreakdown.filter((d) => d.recommendedReductionPct > 0);

    return (
        <ScrollView
            style={styles.container}
            contentContainerStyle={{ paddingBottom: 40 }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
            <View style={styles.headerRow}>
                <View style={{ flex: 1 }}>
                    <Text style={styles.header}>Overproduction Analytics</Text>
                    <Text style={styles.subtext}>Weekly surplus patterns & batch prep recommendations</Text>
                </View>
                <TouchableOpacity style={styles.seedBtn} onPress={handleSeedSampleHistory} disabled={seeding}>
                    <Text style={styles.seedBtnText}>{seeding ? '...' : '+ Demo Data'}</Text>
                </TouchableOpacity>
            </View>

            {/* Top KPI Summary Grid */}
            <View style={styles.kpiGrid}>
                <View style={styles.kpiCard}>
                    <Text style={styles.kpiValue}>
                        {totalRescuedPortions}/{totalListedPortions}
                    </Text>
                    <Text style={styles.kpiLabel}>Portions Rescued</Text>
                </View>
                <View style={styles.kpiCard}>
                    <Text style={[styles.kpiValue, { color: '#16a34a' }]}>
                        {rm(totalRevenueRecovered)}
                    </Text>
                    <Text style={styles.kpiLabel}>Loss Recovered</Text>
                </View>
                <View style={styles.kpiCard}>
                    <Text style={[styles.kpiValue, { color: '#0284c7' }]}>
                        {totalCo2DivertedKg.toFixed(1)} kg
                    </Text>
                    <Text style={styles.kpiLabel}>CO₂e Prevented</Text>
                </View>
            </View>

            {/* Automated Procurement Recommendations Banner */}
            <Text style={styles.sectionTitle}>Procurement Optimization Alerts</Text>
            {topRecommendations.length === 0 ? (
                <View style={styles.infoBox}>
                    <Text style={styles.infoText}>
                        No chronic overproduction alerts yet. Publish surplus drops across multiple days (or tap "+ Demo Data") to generate batch recommendations.
                    </Text>
                </View>
            ) : (
                topRecommendations.map((dish) => (
                    <View key={dish.itemName} style={styles.alertCard}>
                        <Text style={styles.alertBadge}>ACTIONABLE PROCUREMENT INSIGHT</Text>
                        <Text style={styles.alertTitle}>
                            Reduce {dish.itemName} batch prep by ~{dish.recommendedReductionPct}%
                        </Text>
                        <Text style={styles.alertDesc}>
                            Logged as surplus {dish.occurrences} time(s) ({dish.totalListed} total leftover portions, {dish.unsoldRatePct}% uncollected after closing).
                        </Text>
                    </View>
                ))
            )}

            {/* Weekly Surplus Distribution Bar Chart */}
            <Text style={styles.sectionTitle}>Surplus Volume by Day of Week</Text>
            <View style={styles.chartCard}>
                <View style={styles.legendRow}>
                    <View style={styles.legendItem}>
                        <View style={[styles.legendDot, { backgroundColor: '#16a34a' }]} />
                        <Text style={styles.legendText}>Rescued</Text>
                    </View>
                    <View style={styles.legendItem}>
                        <View style={[styles.legendDot, { backgroundColor: '#f59e0b' }]} />
                        <Text style={styles.legendText}>Unsold / Expired</Text>
                    </View>
                </View>

                <View style={styles.barsContainer}>
                    {weeklyStats.map((day) => {
                        const rescuedHeight = Math.round((day.totalRescued / maxDayTotal) * 110);
                        const unsoldHeight = Math.round((day.totalUnsold / maxDayTotal) * 110);

                        return (
                            <View key={day.dayIndex} style={styles.barColumn}>
                                <Text style={styles.barTopCount}>
                                    {day.totalListed > 0 ? day.totalListed : ''}
                                </Text>
                                <View style={styles.barTrack}>
                                    {unsoldHeight > 0 && (
                                        <View style={[styles.barSegmentUnsold, { height: unsoldHeight }]} />
                                    )}
                                    {rescuedHeight > 0 && (
                                        <View style={[styles.barSegmentRescued, { height: rescuedHeight }]} />
                                    )}
                                </View>
                                <Text style={styles.barDayLabel}>{day.dayLabel}</Text>
                            </View>
                        );
                    })}
                </View>
            </View>

            {/* Per-Dish Breakdown Table */}
            <Text style={styles.sectionTitle}>Dish Overproduction Breakdown</Text>
            {dishBreakdown.map((dish) => (
                <View key={dish.itemName} style={styles.dishRow}>
                    <View style={{ flex: 1 }}>
                        <Text style={styles.dishName}>{dish.itemName}</Text>
                        <Text style={styles.dishMeta}>
                            {dish.occurrences} drop(s) • {dish.totalRescued} rescued • {dish.totalUnsold} expired
                        </Text>
                    </View>
                    <View style={styles.dishBadge}>
                        <Text style={styles.dishBadgeText}>{dish.totalListed} total</Text>
                    </View>
                </View>
            ))}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f8fafc', padding: 20 },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 },
    header: { fontSize: 22, fontWeight: '700', color: '#0f172a' },
    subtext: { fontSize: 13, color: '#64748b', marginTop: 2 },
    seedBtn: { backgroundColor: '#e2e8f0', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
    seedBtnText: { fontSize: 12, fontWeight: '700', color: '#334155' },
    kpiGrid: { flexDirection: 'row', gap: 8, marginBottom: 18 },
    kpiCard: { flex: 1, backgroundColor: '#fff', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', alignItems: 'center' },
    kpiValue: { fontSize: 17, fontWeight: '800', color: '#0f172a' },
    kpiLabel: { fontSize: 11, color: '#64748b', marginTop: 3, fontWeight: '600', textAlign: 'center' },
    sectionTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a', marginTop: 8, marginBottom: 10 },
    infoBox: { backgroundColor: '#fff', padding: 14, borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 14 },
    infoText: { fontSize: 13, color: '#64748b', lineHeight: 18 },
    alertCard: { backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fcd34d', borderRadius: 12, padding: 14, marginBottom: 10 },
    alertBadge: { fontSize: 10, fontWeight: '800', color: '#b45309', letterSpacing: 0.5, marginBottom: 3 },
    alertTitle: { fontSize: 15, fontWeight: '700', color: '#78350f', marginBottom: 3 },
    alertDesc: { fontSize: 12, color: '#92400e', lineHeight: 17 },
    chartCard: { backgroundColor: '#fff', borderRadius: 12, padding: 16, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 16 },
    legendRow: { flexDirection: 'row', gap: 16, marginBottom: 12 },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    legendDot: { width: 10, height: 10, borderRadius: 5 },
    legendText: { fontSize: 12, color: '#475569', fontWeight: '600' },
    barsContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', height: 150, paddingTop: 10 },
    barColumn: { flex: 1, alignItems: 'center' },
    barTopCount: { fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4, height: 14 },
    barTrack: { width: 22, height: 110, backgroundColor: '#f1f5f9', borderRadius: 6, justifyContent: 'flex-end', overflow: 'hidden' },
    barSegmentRescued: { width: '100%', backgroundColor: '#16a34a' },
    barSegmentUnsold: { width: '100%', backgroundColor: '#f59e0b' },
    barDayLabel: { fontSize: 12, fontWeight: '600', color: '#334155', marginTop: 6 },
    dishRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 8 },
    dishName: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
    dishMeta: { fontSize: 12, color: '#64748b', marginTop: 2 },
    dishBadge: { backgroundColor: '#f1f5f9', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
    dishBadgeText: { fontSize: 12, fontWeight: '700', color: '#334155' },
});
