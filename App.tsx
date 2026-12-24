import React, { useState, useEffect } from 'react';
import { SafeAreaView, View, StyleSheet, Platform, StatusBar, ActivityIndicator } from 'react-native';
import { useFonts } from 'expo-font';
import { Session } from '@supabase/supabase-js';
import './src/lib/webAlert'; // pop-ups in the browser (Android: src/ui/AlertHost.tsx)
import './src/lib/foregroundNotices'; // phone notifications while the app is open
import { supabase } from './src/lib/supabase';
import AdminPanel from './src/modules/admin/AdminPanel';
import AuthScreen from './src/modules/auth/AuthScreen';
import VendorProfileScreen from './src/modules/vendor/screens/VendorProfileScreen';
import QuickDropScreen from './src/modules/vendor/screens/QuickDropScreen';
import ActiveListingsScreen from './src/modules/vendor/screens/ActiveListingScreen';
import QrScannerScreen from './src/modules/vendor/screens/QrScannerScreen';
import WasteAnalyticsScreen from './src/modules/vendor/screens/WasteAnalyticsScreen';
import StudentNavigator, { StudentTab } from './src/modules/student/StudentNavigator';
import { AlertHost, BannerHost, C, FONT_FILES, TabBar, TabConfig, TopBar } from './src/ui';

type Role = 'student' | 'vendor' | 'admin';
type VendorTab = 'quick-drop' | 'inventory' | 'scan' | 'analytics' | 'profile';

const VENDOR_TABS: TabConfig<VendorTab>[] = [
    { key: 'quick-drop', label: 'Drop', activeIcon: 'add-circle', inactiveIcon: 'add-circle-outline' },
    { key: 'inventory', label: 'Stock', activeIcon: 'layers', inactiveIcon: 'layers-outline' },
    { key: 'scan', label: 'Scan QR', activeIcon: 'qr-code', inactiveIcon: 'qr-code-outline' },
    { key: 'analytics', label: 'Stats', activeIcon: 'bar-chart', inactiveIcon: 'bar-chart-outline' },
    { key: 'profile', label: 'Stall', activeIcon: 'storefront', inactiveIcon: 'storefront-outline' },
];

const STUDENT_TABS: TabConfig<StudentTab>[] = [
    { key: 'feed', label: 'Feed', activeIcon: 'fast-food', inactiveIcon: 'fast-food-outline' },
    { key: 'passes', label: 'Pass', activeIcon: 'ticket', inactiveIcon: 'ticket-outline' },
    { key: 'impact', label: 'Impact', activeIcon: 'leaf', inactiveIcon: 'leaf-outline' },
    { key: 'plan', label: 'Plan', activeIcon: 'card', inactiveIcon: 'card-outline' },
    { key: 'profile', label: 'Profile', activeIcon: 'person-circle', inactiveIcon: 'person-circle-outline' },
];

/** AlertHost sits outside the screens, so a pop-up survives logging in or out. */
export default function App() {
    return <><Screens /><AlertHost /></>;
}

function Screens() {
    const [fontsLoaded, fontError] = useFonts(FONT_FILES); // on an error the phone's own font is used
    const [session, setSession] = useState<Session | null>(null);
    const [role, setRole] = useState<Role | null>(null);
    const [roleLoading, setRoleLoading] = useState(false);
    const [vendorTab, setVendorTab] = useState<VendorTab>('quick-drop');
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

    if (!fontsLoaded && !fontError) return <View style={styles.safeArea} />;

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
                <ActivityIndicator color={C.action} accessibilityLabel="Loading" />
            </SafeAreaView>
        );
    }

    // v1.3: admins get their own panel, on a phone or in a browser
    if (role === 'admin') {
        return (
            <SafeAreaView style={styles.safeArea}>
                <AdminPanel email={session.user.email} onLogout={() => supabase.auth.signOut()} />
            </SafeAreaView>
        );
    }

    const isStudent = role === 'student';

    return (
        <SafeAreaView style={styles.safeArea}>
            <TopBar
                title={isStudent ? 'EcoBite' : 'EcoBite Vendor'}
                email={session.user.email}
                onLogout={() => supabase.auth.signOut()}
            />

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
                    </>
                )}
            </View>

            {isStudent ? (
                <TabBar tabs={STUDENT_TABS} activeTab={studentTab} onChange={setStudentTab} />
            ) : (
                <TabBar<VendorTab>
                    tabs={VENDOR_TABS}
                    activeTab={vendorTab}
                    onChange={setVendorTab}
                />
            )}
            {isStudent ? <BannerHost /> : null}
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: C.ground,
        paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight ?? 36) : 0,
    },
});
