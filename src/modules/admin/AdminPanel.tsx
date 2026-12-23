// The admin's own space: a side menu on a laptop, a menu button on a phone.
// The same code runs in the browser (npx expo start --web) and in the app.
import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';
import AdminVendorAppeals from '../food-safety/components/AdminVendorAppeals';
import AdminIncidentReviewScreen from '../food-safety/screens/AdminIncidentReviewScreen';
import AdminFinanceScreen from '../membership/admin/AdminFinanceScreen';
import ManageRewardsScreen from '../sustainability/screens/ManageRewardsScreen';
import PartnerStallsScreen from '../sustainability/screens/PartnerStallsScreen';
import AdminTapauAppeals from '../tapau/components/AdminTapauAppeals';
import AdminTapauDemerits from '../tapau/components/AdminTapauDemerits';
import AdminTapauDisputes from '../tapau/components/AdminTapauDisputes';
import OverviewPage from './OverviewPage';
import { A } from './theme';
import { AdminPage, Overview, PAGES } from './types';

const WIDE = 820; // px: side menu from here up

interface Props { email: string | undefined; onLogout: () => void }

export default function AdminPanel({ email, onLogout }: Props) {
    const { width } = useWindowDimensions();
    const wide = width >= WIDE;
    const [page, setPage] = useState<AdminPage>('overview');
    const [menuOpen, setMenuOpen] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);
    const [overview, setOverview] = useState<Overview | null>(null);
    const [error, setError] = useState<string | null>(null);

    const loadOverview = useCallback(async () => {
        const { data, error: e } = await supabase.rpc('admin_overview');
        if (e) {
            console.warn('[admin] overview failed:', e.message);
            setError(e.message);
            return;
        }
        setError(null);
        setOverview(data as Overview);
    }, []);

    // Keep the counts in the menu right: on every page change, on Refresh, and every 30 seconds
    useEffect(() => {
        loadOverview();
        const timer = setInterval(loadOverview, 30000);
        return () => clearInterval(timer);
    }, [loadOverview, page, refreshKey]);

    function open(p: AdminPage) {
        setPage(p);
        setMenuOpen(false);
    }

    const menu = (
        <View style={[s.side, !wide && { paddingTop: 52 }]}>
            <View style={s.brand}>
                <Ionicons name="leaf" size={20} color="#86efac" />
                <Text style={s.brandText}>EcoBite Admin</Text>
            </View>
            <ScrollView style={{ flex: 1 }}>
                {PAGES.map((p) => {
                    const on = p.key === page;
                    const waiting = p.waiting && overview ? Number(overview[p.waiting]) : 0;
                    return (
                        <TouchableOpacity key={p.key} style={[s.item, on && s.itemOn]} onPress={() => open(p.key)} accessibilityRole="button" accessibilityState={{ selected: on }}>
                            <Ionicons name={p.icon} size={18} color={on ? '#fff' : A.sideText} />
                            <Text style={[s.itemText, on && s.itemTextOn]}>{p.label}</Text>
                            {waiting > 0 ? <View style={s.badge}><Text style={s.badgeText}>{waiting}</Text></View> : null}
                        </TouchableOpacity>
                    );
                })}
            </ScrollView>
            <Text style={s.email} numberOfLines={1}>{email}</Text>
            <TouchableOpacity style={s.item} onPress={onLogout} accessibilityRole="button">
                <Ionicons name="log-out-outline" size={18} color={A.sideText} />
                <Text style={s.itemText}>Log out</Text>
            </TouchableOpacity>
        </View>
    );

    return (
        <View style={s.root}>
            {wide ? menu : null}
            <View style={s.main}>
                <View style={s.header}>
                    {!wide ? (
                        <TouchableOpacity onPress={() => setMenuOpen(true)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Open menu">
                            <Ionicons name="menu" size={26} color={A.text} />
                        </TouchableOpacity>
                    ) : null}
                    <Text style={s.title}>{PAGES.find((p) => p.key === page)?.label}</Text>
                    <TouchableOpacity style={s.refresh} onPress={() => setRefreshKey((k) => k + 1)} accessibilityRole="button">
                        <Ionicons name="refresh" size={16} color={A.green} />
                        <Text style={s.refreshText}>Refresh</Text>
                    </TouchableOpacity>
                </View>
                {/* The key reloads the page's data when Refresh is pressed */}
                <View style={s.page} key={`${page}-${refreshKey}`}>
                    {page === 'overview' && <OverviewPage data={overview} error={error} onOpen={open} />}
                    {page === 'reports' && <AdminIncidentReviewScreen show="reports" />}
                    {page === 'tapau' && (
                        <ScrollView contentContainerStyle={s.scroll}>
                            <TapauPage onDecided={loadOverview} />
                        </ScrollView>
                    )}
                    {page === 'appeals' && (
                        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
                            <AdminVendorAppeals onDecided={loadOverview} onOpenReports={() => open('reports')} />
                            <AdminTapauAppeals refreshing={false} onDecided={loadOverview} />
                        </ScrollView>
                    )}
                    {page === 'stalls' && <StallsPage />}
                    {page === 'rewards' && <ManageRewardsScreen />}
                    {page === 'finance' && <AdminFinanceScreen />}
                </View>
            </View>

            {!wide ? (
                <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
                    <View style={s.drawer}>
                        {menu}
                        <Pressable style={{ flex: 1 }} onPress={() => setMenuOpen(false)} accessibilityLabel="Close menu" />
                    </View>
                </Modal>
            ) : null}
        </View>
    );
}

/** Deciding a dispute can add a penalty, so the penalty list below reloads with it. */
function TapauPage({ onDecided }: { onDecided: () => void }) {
    const [key, setKey] = useState(0);
    return (
        <>
            <AdminTapauDisputes refreshing={false} onDecided={() => { setKey((k) => k + 1); onDecided(); }} />
            <AdminTapauDemerits key={key} refreshing={false} />
        </>
    );
}

function StallsPage() {
    const [view, setView] = useState<'demerits' | 'partners'>('demerits');
    return (
        <View style={{ flex: 1 }}>
            <View style={s.tabs}>
                {([['demerits', 'Demerits'], ['partners', 'Partner stalls']] as const).map(([k, label]) => (
                    <TouchableOpacity key={k} style={[s.tab, view === k && s.tabOn]} onPress={() => setView(k)} accessibilityRole="tab" accessibilityState={{ selected: view === k }}>
                        <Text style={[s.tabText, view === k && s.tabTextOn]}>{label}</Text>
                    </TouchableOpacity>
                ))}
            </View>
            {view === 'demerits' ? <AdminIncidentReviewScreen show="stalls" /> : <PartnerStallsScreen />}
        </View>
    );
}

const s = StyleSheet.create({
    root: { flex: 1, flexDirection: 'row', backgroundColor: A.bg },
    side: { width: 236, backgroundColor: A.side, paddingVertical: 20, paddingHorizontal: 12 },
    brand: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, marginBottom: 20 },
    brandText: { color: '#fff', fontSize: 16, fontWeight: '700' },
    item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 10, borderRadius: 8, marginBottom: 2 },
    itemOn: { backgroundColor: 'rgba(255,255,255,0.12)' },
    itemText: { flex: 1, color: A.sideText, fontSize: 14, fontWeight: '500' },
    itemTextOn: { color: '#fff', fontWeight: '700' },
    badge: { minWidth: 22, borderRadius: 11, backgroundColor: '#fbbf24', paddingHorizontal: 6, paddingVertical: 2, alignItems: 'center' },
    badgeText: { color: '#451a03', fontSize: 12, fontWeight: '700' },
    email: { color: A.sideText, fontSize: 12, paddingHorizontal: 10, marginTop: 12, marginBottom: 4 },
    main: { flex: 1, minWidth: 0 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: A.card, borderBottomWidth: 1, borderBottomColor: A.border },
    title: { flex: 1, fontSize: 20, fontWeight: '700', color: A.text },
    refresh: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 10 },
    refreshText: { color: A.green, fontWeight: '700', fontSize: 14 },
    page: { flex: 1, width: '100%', maxWidth: 1400 },
    scroll: { padding: 16, paddingBottom: 40 },
    drawer: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(15,23,42,0.5)', paddingTop: 0 },
    tabs: { flexDirection: 'row', gap: 20, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: A.border },
    tab: { paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
    tabOn: { borderBottomColor: A.green },
    tabText: { fontSize: 14, color: A.muted, fontWeight: '600' },
    tabTextOn: { color: A.green, fontWeight: '700' },
});
