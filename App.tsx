import React, { useState, useEffect } from 'react';
import {
    SafeAreaView, View, Text, TouchableOpacity,
    StyleSheet, Platform, StatusBar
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

type VendorTab = 'quick-drop' | 'inventory' | 'scan' | 'analytics' | 'profile';

interface TabConfig {
    key: VendorTab;
    label: string;
    activeIcon: keyof typeof Ionicons.glyphMap;
    inactiveIcon: keyof typeof Ionicons.glyphMap;
}

const VENDOR_TABS: TabConfig[] = [
    { key: 'quick-drop', label: 'Drop', activeIcon: 'add-circle', inactiveIcon: 'add-circle-outline' },
    { key: 'inventory', label: 'Stock', activeIcon: 'layers', inactiveIcon: 'layers-outline' },
    { key: 'scan', label: 'Scan QR', activeIcon: 'qr-code', inactiveIcon: 'qr-code-outline' },
    { key: 'analytics', label: 'Stats', activeIcon: 'bar-chart', inactiveIcon: 'bar-chart-outline' },
    { key: 'profile', label: 'Stall', activeIcon: 'storefront', inactiveIcon: 'storefront-outline' },
];

export default function App() {
    const [session, setSession] = useState<Session | null>(null);
    const [activeTab, setActiveTab] = useState<VendorTab>('quick-drop');

    useEffect(() => {
        supabase.auth.getSession().then(({ data: { session } }) => setSession(session));
        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setSession(session));
        return () => subscription.unsubscribe();
    }, []);

    if (!session) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <AuthScreen />
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            {/* Polished Top Header Bar */}
            <View style={styles.topBar}>
                <View style={styles.brandGroup}>
                    <View style={styles.brandBadge}>
                        <Ionicons name="leaf" size={14} color="#fff" />
                    </View>
                    <View>
                        <Text style={styles.brandTitle}>EcoBite Vendor</Text>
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
                {activeTab === 'quick-drop' && <QuickDropScreen />}
                {activeTab === 'inventory' && <ActiveListingsScreen />}
                {activeTab === 'scan' && <QrScannerScreen />}
                {activeTab === 'analytics' && <WasteAnalyticsScreen />}
                {activeTab === 'profile' && <VendorProfileScreen />}
            </View>

            {/* Elevated, Divided Bottom Tab Bar */}
            <View style={styles.bottomNavWrapper}>
                <View style={styles.bottomNav}>
                    {VENDOR_TABS.map((tab, index) => {
                        const isActive = activeTab === tab.key;
                        const showDivider = index < VENDOR_TABS.length - 1;

                        return (
                            <React.Fragment key={tab.key}>
                                <TouchableOpacity
                                    style={styles.navItem}
                                    activeOpacity={0.75}
                                    onPress={() => setActiveTab(tab.key)}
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
    },
    brandBadge: {
        width: 30,
        height: 30,
        borderRadius: 8,
        backgroundColor: '#16a34a',
        alignItems: 'center',
        justifyContent: 'center',
    },
    brandTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: '#0f172a',
    },
    userEmail: {
        fontSize: 12,
        color: '#64748b',
        maxWidth: 200,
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