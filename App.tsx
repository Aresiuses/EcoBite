import React, { useState, useEffect } from 'react';
import {
    SafeAreaView, View, Text, TouchableOpacity,
    StyleSheet, Platform, StatusBar, ActivityIndicator
} from 'react-native';
import { Session } from '@supabase/supabase-js';
import { supabase } from './src/lib/supabase';
import AuthScreen from './src/modules/auth/AuthScreen';
import VendorProfileScreen from './src/modules/vendor/screens/VendorProfileScreen';
import QuickDropScreen from "./src/modules/vendor/screens/QuickDropScreen";
// EDIT 1: Module 4 admin screen
import AdminIncidentReviewScreen from './src/modules/food-safety/screens/AdminIncidentReviewScreen';

type VendorTab = 'quick-drop' | 'profile';

export default function App() {
    const [session, setSession] = useState<Session | null>(null);
    const [activeTab, setActiveTab] = useState<VendorTab>('quick-drop')

    // EDIT 2: load the signed-in user's role (student / vendor / admin)
    const [role, setRole] = useState<string | null>(null);

    useEffect(() => {
        if (!session) { setRole(null); return; }
        supabase
            .from('profiles')
            .select('role')
            .eq('id', session.user.id)
            .single()
            .then(({ data }) => setRole(data?.role ?? null));
    }, [session]);

    useEffect(() => {
        supabase.auth.getSession().then(({ data: { session } }) => {
            setSession(session);
        });

        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
            setSession(session);
        });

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
            <View style={styles.topBar}>
                <Text style={styles.userEmail}>{session.user.email}</Text>
                <TouchableOpacity onPress={() => supabase.auth.signOut()} style={styles.logoutBtn}>
                    <Text style={styles.logoutText}>Log Out</Text>
                </TouchableOpacity>
            </View>

            {/* EDIT 3: each role only sees its own screens */}
            <View style={{ flex: 1 }}>
                {role === 'admin' ? (
                    <AdminIncidentReviewScreen />
                ) : role === 'vendor' ? (
                    activeTab === 'quick-drop' ? <QuickDropScreen /> : <VendorProfileScreen />
                ) : role === 'student' ? (
                    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
                        <Text style={{ fontSize: 16, fontWeight: '700', color: '#0f172a' }}>
                            Student screens coming soon
                        </Text>
                    </View>
                ) : (
                    <ActivityIndicator style={{ flex: 1 }} size="large" color="#16a34a" />
                )}
            </View>

            {/* EDIT 4: bottom tabs per role */}
            {role === 'admin' ? (
                <View style={styles.bottomNav}>
                    <View style={styles.navItem}>
                        <Text style={[styles.navText, styles.navTextActive]} numberOfLines={1}>Reports</Text>
                    </View>
                </View>
            ) : role === 'vendor' ? (
                <View style={styles.bottomNav}>
                    <TouchableOpacity style={styles.navItem} onPress={() => setActiveTab('quick-drop')}>
                        <Text style={[styles.navText, activeTab === 'quick-drop' && styles.navTextActive]}>
                            + Quick Drop
                        </Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.navItem} onPress={() => setActiveTab('profile')}>
                        <Text style={[styles.navText, activeTab === 'profile' && styles.navTextActive]}>
                            Stall Profile
                        </Text>
                    </TouchableOpacity>
                </View>
            ) : null}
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
        paddingHorizontal: 20,
        paddingVertical: 12,
        backgroundColor: '#fff',
        borderBottomWidth: 1,
        borderBottomColor: '#e2e8f0',
    },
    userEmail: { fontSize: 13, color: '#475569', fontWeight: '500' },
    logoutBtn: { paddingVertical: 4, paddingHorizontal: 8 },
    logoutText: { fontSize: 13, color: '#dc2626', fontWeight: '700' },
    bottomNav: {
        flexDirection: 'row',
        backgroundColor: '#fff',
        borderTopWidth: 1,
        borderTopColor: '#e2e8f0',
        paddingVertical: 12,
    },
    navItem: {flex: 1, alignItems: 'center' },
    navText: {fontSize: 14, fontWeight: '600', color: '#64748b'},
    navTextActive: {color: '#16a34a', fontWeight: '800'},
});