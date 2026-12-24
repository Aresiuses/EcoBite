// The admin's own space: a side menu on a laptop, a menu button on a phone.
// The same code runs in the browser (npx expo start --web) and in the app.
import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';
import { AdminScroll, Button, C, IconName, Mark, R, S, Segments, t, useWide } from '../../ui';
import AdminVendorAppeals from '../food-safety/components/AdminVendorAppeals';
import AdminIncidentReviewScreen from '../food-safety/screens/AdminIncidentReviewScreen';
import AdminFinanceScreen from '../membership/admin/AdminFinanceScreen';
import ManageRewardsScreen from '../sustainability/screens/ManageRewardsScreen';
import PartnerStallsScreen from '../sustainability/screens/PartnerStallsScreen';
import AdminRatings from '../ratings/AdminRatings';
import AdminTapauAppeals from '../tapau/components/AdminTapauAppeals';
import AdminTapauDemerits from '../tapau/components/AdminTapauDemerits';
import AdminTapauDisputes from '../tapau/components/AdminTapauDisputes';
import OverviewPage from './OverviewPage';
import { AdminPage, Overview, PAGES } from './types';

interface Props { email: string | undefined; onLogout: () => void }

export default function AdminPanel({ email, onLogout }: Props) {
    const wide = useWide();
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
        <View style={[s.side, !wide && s.sideDrawer]}>
            <View style={s.brand}>
                <Mark onInk size={34} />
                <Text style={[t.button, { flex: 1, color: C.card }]}>EcoBite Admin</Text>
                {!wide ? (
                    <Pressable style={s.square} onPress={() => setMenuOpen(false)} accessibilityRole="button" accessibilityLabel="Close menu">
                        <Ionicons name="close" size={24} color={C.card} />
                    </Pressable>
                ) : null}
            </View>
            <ScrollView style={{ flex: 1 }}>
                {PAGES.map((p) => (
                    <MenuItem
                        key={p.key} label={p.label} icon={p.key === page ? p.iconOn : p.icon} on={p.key === page}
                        waiting={p.waiting && overview ? Number(overview[p.waiting]) : 0} onPress={() => open(p.key)}
                    />
                ))}
            </ScrollView>
            <Text style={[t.small, s.email]} numberOfLines={1}>{email}</Text>
            <MenuItem label="Log out" icon="log-out-outline" onPress={onLogout} />
        </View>
    );

    return (
        <View style={s.root}>
            {wide ? menu : null}
            <View style={s.main}>
                <View style={[s.header, wide && s.headerWide]}>
                    {!wide ? (
                        <Pressable style={s.square} onPress={() => setMenuOpen(true)} accessibilityRole="button" accessibilityLabel="Open menu">
                            <Ionicons name="menu" size={28} color={C.ink} />
                        </Pressable>
                    ) : null}
                    <Text style={[wide ? t.display : t.title, { flex: 1 }]} numberOfLines={1} accessibilityRole="header">{PAGES.find((p) => p.key === page)?.label}</Text>
                    <Button kind="quiet" icon="refresh" label="Refresh" onPress={() => setRefreshKey((k) => k + 1)} />
                </View>
                {/* The key reloads the page's data when Refresh is pressed */}
                <View style={{ flex: 1 }} key={`${page}-${refreshKey}`}>
                    {page === 'overview' && <OverviewPage data={overview} error={error} onOpen={open} />}
                    {page === 'reports' && <AdminIncidentReviewScreen show="reports" onDecided={loadOverview} />}
                    {page === 'tapau' && <AdminScroll><TapauPage onDecided={loadOverview} /></AdminScroll>}
                    {page === 'appeals' && (
                        <AdminScroll>
                            <AdminVendorAppeals onDecided={loadOverview} onOpenReports={() => open('reports')} />
                            <AdminTapauAppeals refreshing={false} onDecided={loadOverview} />
                        </AdminScroll>
                    )}
                    {page === 'stalls' && <StallsPage />}
                    {page === 'rewards' && <ManageRewardsScreen />}
                    {/* The count in the menu and on the Overview is about refunds, so open those first */}
                    {page === 'finance' && <AdminFinanceScreen start={Number(overview?.refunds) > 0 ? 'refunds' : 'pricing'} onDecided={loadOverview} />}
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

function MenuItem({ label, icon, on = false, waiting = 0, onPress }: { label: string; icon: IconName; on?: boolean; waiting?: number; onPress: () => void }) {
    const color = on ? C.ink : C.line;
    return (
        <Pressable
            onPress={onPress} accessibilityRole="button" accessibilityLabel={waiting > 0 ? `${label}, ${waiting} waiting` : label} accessibilityState={{ selected: on }} aria-selected={on}
            style={({ pressed }) => [s.item, on && { backgroundColor: C.leafTint }, pressed && { opacity: 0.75 }]}
        >
            <Ionicons name={icon} size={20} color={color} />
            <Text style={[on ? t.strong : t.body, { flex: 1, color }]}>{label}</Text>
            {waiting > 0 ? <View style={s.badge}><Text style={t.smallStrong}>{waiting}</Text></View> : null}
        </Pressable>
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

type StallView = 'demerits' | 'ratings' | 'partners';
const STALL_VIEWS: { key: StallView; label: string }[] = [
    { key: 'demerits', label: 'Demerits' },
    { key: 'ratings', label: 'Ratings' },
    { key: 'partners', label: 'Partner stalls' },
];

function StallsPage() {
    const wide = useWide();
    const [view, setView] = useState<StallView>('demerits');
    return (
        <View style={{ flex: 1 }}>
            <View style={[s.tabs, wide && s.tabsWide]}><Segments items={STALL_VIEWS} value={view} onChange={setView} /></View>
            {view === 'demerits' ? <AdminIncidentReviewScreen show="stalls" /> : view === 'ratings' ? <AdminRatings /> : <PartnerStallsScreen />}
        </View>
    );
}

const s = StyleSheet.create({
    root: { flex: 1, flexDirection: 'row', backgroundColor: C.ground },
    side: { width: 224, backgroundColor: C.ink, paddingVertical: S.lg, paddingHorizontal: S.md },
    sideDrawer: { width: 288, paddingTop: Platform.OS === 'web' ? S.lg : 52 }, // clear of the status bar
    brand: { flexDirection: 'row', alignItems: 'center', gap: S.sm, minHeight: 44, paddingLeft: S.xs, marginBottom: S.lg },
    square: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    item: { flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: 48, paddingHorizontal: S.md, borderRadius: R.control, marginBottom: S.xs },
    badge: { minWidth: 26, borderRadius: R.pill, backgroundColor: C.kunyit, paddingHorizontal: S.sm, paddingVertical: 3, alignItems: 'center' },
    email: { color: C.line, paddingHorizontal: S.md, marginVertical: S.sm },
    main: { flex: 1, minWidth: 0 },
    header: { flexDirection: 'row', alignItems: 'center', gap: S.xs, paddingLeft: S.xs, paddingRight: S.lg, paddingVertical: S.sm, borderBottomWidth: 1, borderBottomColor: C.line },
    headerWide: { maxWidth: 1200, paddingLeft: 28, paddingRight: 28 - S.xs, paddingTop: S.lg, paddingBottom: 0, borderBottomWidth: 0 },
    drawer: { flex: 1, flexDirection: 'row', backgroundColor: C.backdrop },
    tabs: { paddingHorizontal: S.lg, paddingTop: S.lg },
    tabsWide: { width: 420, paddingLeft: 28, paddingRight: 0 },
});
