import React, { useState, useEffect } from 'react';
import {
    SafeAreaView, View, Text, TouchableOpacity,
    StyleSheet, Platform, StatusBar, ActivityIndicator, Image
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Session } from '@supabase/supabase-js';
import { supabase } from './src/lib/supabase';
import AuthScreen from './src/modules/auth/AuthScreen';
import VendorProfileScreen from './src/modules/vendor/screens/VendorProfileScreen';
import QuickDropScreen from './src/modules/vendor/screens/QuickDropScreen';
import ActiveListingsScreen from './src/modules/vendor/screens/ActiveListingScreen';
import QrScannerScreen from './src/modules/vendor/screens/QrScannerScreen';
import WasteAnalyticsScreen from './src/modules/vendor/screens/WasteAnalyticsScreen';
import StudentNavigator, { StudentTab } from './src/modules/student/StudentNavigator';
import AdminRewardsNavigator from './src/modules/sustainability/AdminRewardsNavigator';
import { AdminIncidentReviewScreen } from './src/modules/food-safety';
import AdminFinanceScreen from './src/modules/membership/admin/AdminFinanceScreen';

type Role = 'student' | 'vendor' | 'admin';
type VendorTab = 'quick-drop' | 'inventory' | 'scan' | 'analytics' | 'profile';
type StaffTab = VendorTab | 'rewards' | 'incidents' | 'finance'; // admin-only: rewards (UC-SU08), reports, finance (v1.2)

interface TabConfig<K extends string> {
    key: K;
    label: string;
    activeIcon: keyof typeof Ionicons.glyphMap;
    inactiveIcon: keyof typeof Ionicons.glyphMap;
}

const VENDOR_TABS: TabConfig<VendorTab>[] = [
    { key: 'quick-drop', label: 'Drop', activeIcon: 'add-circle', inactiveIcon: 'add-circle-outline' },
    { key: 'inventory', label: 'Stock', activeIcon: 'layers', inactiveIcon: 'layers-outline' },
    { key: 'scan', label: 'Scan QR', activeIcon: 'qr-code', inactiveIcon: 'qr-code-outline' },
    { key: 'analytics', label: 'Stats', activeIcon: 'bar-chart', inactiveIcon: 'bar-chart-outline' },
    { key: 'profile', label: 'Stall', activeIcon: 'storefront', inactiveIcon: 'storefront-outline' },
];

// Admins see the vendor tabs plus the reward store manager (Sustainability module, UC-SU08).
const ADMIN_TABS: TabConfig<StaffTab>[] = [
    ...VENDOR_TABS,
    { key: 'rewards', label: 'Rewards', activeIcon: 'gift', inactiveIcon: 'gift-outline' },
    {key: 'incidents', label: 'Reports', activeIcon: 'shield-checkmark', inactiveIcon: 'shield-checkmark-outline'},
    { key: 'finance', label: 'Finance', activeIcon: 'cash', inactiveIcon: 'cash-outline' },
];

const STUDENT_TABS: TabConfig<StudentTab>[] = [
    { key: 'feed', label: 'Feed', activeIcon: 'fast-food', inactiveIcon: 'fast-food-outline' },
    { key: 'passes', label: 'Pass', activeIcon: 'ticket', inactiveIcon: 'ticket-outline' },
    { key: 'impact', label: 'Impact', activeIcon: 'leaf', inactiveIcon: 'leaf-outline' },
    { key: 'plan', label: 'Plan', activeIcon: 'card', inactiveIcon: 'card-outline' },
    { key: 'profile', label: 'Profile', activeIcon: 'person-circle', inactiveIcon: 'person-circle-outline' },
];

// Shared elevated, divided bottom tab bar used by every role.
function BottomTabBar<K extends string>({
    tabs, activeTab, onChange,
}: { tabs: TabConfig<K>[]; activeTab: K; onChange: (key: K) => void }) {
    return (
        <View style={styles.bottomNavWrapper}>
            <View style={styles.bottomNav}>
                {tabs.map((tab, index) => {
                    const isActive = activeTab === tab.key;
                    const showDivider = index < tabs.length - 1;

                    return (
                        <React.Fragment key={tab.key}>
                            <TouchableOpacity
                                style={styles.navItem}
                                activeOpacity={0.75}
                                onPress={() => onChange(tab.key)}
                            >
                                <View style={[styles.navPill, isActive && styles.navPillActive]}>
                                    <Ionicons
                                        name={isActive ? tab.activeIcon : tab.inactiveIcon}
                                        size={20}
                                        color={isActive ? '#16a34a' : '#64748b'}
                                    />
                                    <Text
                                        numberOfLines={1}
                                        style={[styles.navText, isActive && styles.navTextActive]}
                                    >
                                        {tab.label}
                                    </Text>
                                </View>
                            </TouchableOpacity>

                            {showDivider && <View style={styles.tabDivider} />}
                        </React.Fragment>
                    );
                })}
            </View>
        </View>
    );
}

export default function App() {
    const [session, setSession] = useState<Session | null>(null);
    const [role, setRole] = useState<Role | null>(null);
    const [roleLoading, setRoleLoading] = useState(false);
    const [vendorTab, setVendorTab] = useState<StaffTab>('quick-drop');
    const [studentTab, setStudentTab] = useState<StudentTab>('feed');

    useEffect(() => {
        supabase.auth.getSession().then(({ data: { session } }) => setSession(session));
        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setSession(session));
        return () => subscription.unsubscribe();
    }, []);

    // Role-based routing: fetch profiles.role on login so students and vendors see different tabs.
    useEffect(() => {
        if (!session) {
            setRole(null);
            setVendorTab('quick-drop');
            setStudentTab('feed');
            return;
        }
        setRoleLoading(true);
        supabase
            .from('profiles')
            .select('role')
            .eq('id', session.user.id)
            .single()
            .then(({ data }) => {
                setRole((data?.role as Role) ?? 'student');
                setRoleLoading(false);
            });
    }, [session]);

    if (!session) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <AuthScreen />
            </SafeAreaView>
        );
    }

    if (roleLoading || !role) {
        return (
            <SafeAreaView style={[styles.safeArea, { justifyContent: 'center' }]}>
                <ActivityIndicator color="#16a34a" />
            </SafeAreaView>
        );
    }

    const isStudent = role === 'student';

    return (
        <SafeAreaView style={styles.safeArea}>
            {/* Polished Top Header Bar */}
            <View style={styles.topBar}>
                <View style={styles.brandGroup}>
                    <Image
                        source={require('./assets/ecobite-logo.png')}
                        style={styles.brandLogo}
                        resizeMode="contain"
                    />
                    <View style={{ flex: 1 }}>
                        <Text style={styles.brandTitle}>
                            {isStudent ? 'EcoBite' : role === 'admin' ? 'EcoBite Admin' : 'EcoBite Vendor'}
                        </Text>
                        <Text style={styles.userEmail} numberOfLines={1}>
                            {session.user.email}
                        </Text>
                    </View>
                </View>

                <TouchableOpacity onPress={() => supabase.auth.signOut()} style={styles.logoutBtn}>
                    <Ionicons name="log-out-outline" size={16} color="#dc2626" />
                    <Text style={styles.logoutText}>Log Out</Text>
                </TouchableOpacity>
            </View>

            {/* Main Screen Content */}
            <View style={{ flex: 1 }}>
                {isStudent ? (
                    <StudentNavigator tab={studentTab} onTabChange={setStudentTab} />
                ) : (
                    <>
                        {vendorTab === 'quick-drop' && <QuickDropScreen />}
                        {vendorTab === 'inventory' && <ActiveListingsScreen />}
                        {vendorTab === 'scan' && <QrScannerScreen />}
                        {vendorTab === 'analytics' && <WasteAnalyticsScreen />}
                        {vendorTab === 'profile' && <VendorProfileScreen />}
                        {vendorTab === 'rewards' && role === 'admin' && <AdminRewardsNavigator />}
                        {vendorTab === 'incidents' && role === 'admin' && <AdminIncidentReviewScreen />}
                        {vendorTab === 'finance' && role === 'admin' && <AdminFinanceScreen />}
                    </>
                )}
            </View>

            {/* Elevated, Divided Bottom Tab Bar */}
            {isStudent ? (
                <BottomTabBar tabs={STUDENT_TABS} activeTab={studentTab} onChange={setStudentTab} />
            ) : (
                <BottomTabBar<StaffTab>
                    tabs={role === 'admin' ? ADMIN_TABS : VENDOR_TABS}
                    activeTab={vendorTab}
                    onChange={setVendorTab}
                />
            )}
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: '#f8fafc',
        paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight ?? 36) : 0,
    },
    topBar: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 18,
        paddingVertical: 12,
        backgroundColor: '#fff',
        borderBottomWidth: 1,
        borderBottomColor: '#e2e8f0',
        elevation: 2,
        shadowColor: '#0f172a',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 3,
    },
    brandGroup: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        flex: 1,
        marginRight: 10,
    },
    brandLogo: {
        width: 38,
        height: 38,
        borderRadius: 8,
        backgroundColor: '#ffffff',
    },
    brandTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: '#0f172a',
    },
    userEmail: {
        fontSize: 12,
        color: '#64748b',
    },
    logoutBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#fef2f2',
        borderWidth: 1,
        borderColor: '#fecaca',
        paddingVertical: 6,
        paddingHorizontal: 10,
        borderRadius: 8,
    },
    logoutText: {
        fontSize: 12,
        color: '#dc2626',
        fontWeight: '700',
    },
    bottomNavWrapper: {
        backgroundColor: '#fff',
        borderTopWidth: 1,
        borderTopColor: '#e2e8f0',
        // Lifts the tab bar cleanly above Android's bottom gesture/navigation area
        paddingBottom: Platform.OS === 'android' ? 18 : 24,
        paddingTop: 8,
        paddingHorizontal: 8,
        elevation: 10,
        shadowColor: '#0f172a',
        shadowOffset: { width: 0, height: -2 },
        shadowOpacity: 0.06,
        shadowRadius: 6,
    },
    bottomNav: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    navItem: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 2,
    },
    navPill: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 6,
        paddingHorizontal: 6,
        borderRadius: 12,
        width: '100%',
        gap: 3,
    },
    navPillActive: {
        backgroundColor: '#dcfce7',
    },
    navText: {
        fontSize: 11,
        fontWeight: '600',
        color: '#64748b',
    },
    navTextActive: {
        color: '#15803d',
        fontWeight: '800',
    },
    tabDivider: {
        width: 1,
        height: 26,
        backgroundColor: '#e2e8f0',
    },
});
