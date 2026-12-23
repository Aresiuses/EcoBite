import React, { useState } from 'react';
import {
    View, Text, TextInput, TouchableOpacity, StyleSheet,
    Alert, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Image
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';
import LegalDocModal from '../membership/components/LegalDocModal';
import { LegalDocId } from '../membership/legalContent';

const DESASISWA_LIST = [
    'Restu', 'Saujana', 'Tekun', 'Indah Kembara',
    'Aman Damai', 'Fajar Harapan', 'Bakti Permai', 'Cahaya Gemilang'
];

export default function AuthScreen() {
    const [isLogin, setIsLogin] = useState(true);
    const [role, setRole] = useState<'student' | 'vendor'>('vendor');
    const [fullName, setFullName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [desasiswa, setDesasiswa] = useState(DESASISWA_LIST[0]);
    const [loading, setLoading] = useState(false);
    // v1.2: sign-up needs agreement to the legal pages
    const [agreed, setAgreed] = useState(false);
    const [legalDoc, setLegalDoc] = useState<LegalDocId | null>(null);

    async function handleAuth() {
        const cleanEmail = email.trim().toLowerCase();

        if (!cleanEmail || !password) {
            Alert.alert('Missing Fields', 'Please enter your email and password.');
            return;
        }

        if (!isLogin) {
            if (!agreed) {
                Alert.alert('Agreement Required', 'Please agree to the Terms & Conditions, User Agreement and Privacy Notice to create an account.');
                return;
            }
            if (!fullName.trim()) {
                Alert.alert('Missing Name', 'Please enter your full name.');
                return;
            }
            // Enforce USM email requirement for Students (Section 5.2a)
            if (role === 'student' && !cleanEmail.endsWith('@student.usm.my')) {
                Alert.alert(
                    'USM Email Required',
                    'Students must register using an official @student.usm.my email address.'
                );
                return;
            }
        }

        setLoading(true);

        if (isLogin) {
            const { error } = await supabase.auth.signInWithPassword({
                email: cleanEmail,
                password,
            });

            setLoading(false);
            if (error) {
                Alert.alert('Login Failed', error.message);
            }
        } else {
            // 1. Create Supabase Auth User
            const { data: authData, error: signUpError } = await supabase.auth.signUp({
                email: cleanEmail,
                password,
            });

            if (signUpError || !authData.user) {
                setLoading(false);
                Alert.alert('Sign Up Failed', signUpError?.message || 'Unable to create account.');
                return;
            }

            // 2. Create corresponding row in 'profiles' table
            const { error: profileError } = await supabase.from('profiles').insert({
                id: authData.user.id,
                email: cleanEmail,
                full_name: fullName.trim(),
                role: role,
                desasiswa: role === 'student' ? desasiswa : null,
            });

            setLoading(false);
            if (profileError) {
                Alert.alert('Profile Setup Error', profileError.message);
            } else {
                Alert.alert(
                    'Account Created',
                    'Welcome to EcoBite! (If email confirmation is enabled in Supabase, please check your inbox.)'
                );
            }
        }
    }

    return (
        <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
            <ScrollView contentContainerStyle={styles.container}>
                <View style={styles.logoContainer}>
                    <Image
                        source={require('../../../assets/ecobite-logo.png')}
                        style={styles.logo}
                        resizeMode="contain"
                    />
                </View>

                <View style={styles.card}>
                    <Text style={styles.title}>{isLogin ? 'Welcome Back' : 'Create an Account'}</Text>

                    {!isLogin && (
                        <>
                            <Text style={styles.label}>I am registering as a:</Text>
                            <View style={styles.roleRow}>
                                <TouchableOpacity
                                    style={[styles.roleBtn, role === 'vendor' && styles.roleBtnActive]}
                                    onPress={() => setRole('vendor')}
                                >
                                    <Text style={[styles.roleText, role === 'vendor' && styles.roleTextActive]}>
                                        Cafeteria Vendor / Host
                                    </Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.roleBtn, role === 'student' && styles.roleBtnActive]}
                                    onPress={() => setRole('student')}
                                >
                                    <Text style={[styles.roleText, role === 'student' && styles.roleTextActive]}>
                                        USM Student
                                    </Text>
                                </TouchableOpacity>
                            </View>

                            <Text style={styles.label}>Full Name</Text>
                            <TextInput
                                style={styles.input}
                                placeholder="e.g., Ali bin Abu"
                                value={fullName}
                                onChangeText={setFullName}
                            />

                            {role === 'student' && (
                                <>
                                    <Text style={styles.label}>Residential College (Desasiswa)</Text>
                                    <View style={styles.chipRow}>
                                        {DESASISWA_LIST.map((item) => (
                                            <TouchableOpacity
                                                key={item}
                                                style={[styles.chip, desasiswa === item && styles.chipActive]}
                                                onPress={() => setDesasiswa(item)}
                                            >
                                                <Text style={[styles.chipText, desasiswa === item && styles.chipTextActive]}>
                                                    {item}
                                                </Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>
                                </>
                            )}
                        </>
                    )}

                    <Text style={styles.label}>Email Address</Text>
                    <TextInput
                        style={styles.input}
                        placeholder={
                            !isLogin && role === 'student'
                                ? 'name@student.usm.my'
                                : 'vendor@example.com'
                        }
                        autoCapitalize="none"
                        keyboardType="email-address"
                        value={email}
                        onChangeText={setEmail}
                    />

                    <Text style={styles.label}>Password</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="Minimum 6 characters"
                        secureTextEntry
                        value={password}
                        onChangeText={setPassword}
                    />

                    {!isLogin && (
                        <TouchableOpacity style={styles.agreeRow} onPress={() => setAgreed(!agreed)} activeOpacity={0.8}>
                            <Ionicons name={agreed ? 'checkbox' : 'square-outline'} size={20} color={agreed ? '#16a34a' : '#94a3b8'} />
                            <Text style={styles.agreeText}>
                                I agree to the{' '}
                                <Text style={styles.agreeLink} onPress={() => setLegalDoc('terms')}>Terms & Conditions</Text>,{' '}
                                <Text style={styles.agreeLink} onPress={() => setLegalDoc('agreement')}>User Agreement</Text>,{' '}
                                <Text style={styles.agreeLink} onPress={() => setLegalDoc('disclaimer')}>Disclaimer</Text> and{' '}
                                <Text style={styles.agreeLink} onPress={() => setLegalDoc('privacy')}>Privacy Notice</Text>.
                            </Text>
                        </TouchableOpacity>
                    )}

                    <TouchableOpacity style={styles.primaryBtn} onPress={handleAuth} disabled={loading}>
                        {loading ? (
                            <ActivityIndicator color="#fff" />
                        ) : (
                            <Text style={styles.primaryBtnText}>{isLogin ? 'Log In' : 'Sign Up'}</Text>
                        )}
                    </TouchableOpacity>

                    <TouchableOpacity style={styles.switchModeBtn} onPress={() => setIsLogin(!isLogin)}>
                        <Text style={styles.switchModeText}>
                            {isLogin
                                ? "Don't have an account? Sign Up"
                                : 'Already have an account? Log In'}
                        </Text>
                    </TouchableOpacity>
                </View>
            </ScrollView>
            <LegalDocModal docId={legalDoc} onClose={() => setLegalDoc(null)} />
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: { flexGrow: 1, backgroundColor: '#f1f5f9', justifyContent: 'center', padding: 20 },
    brandBox: { alignItems: 'center', marginBottom: 24 },
    logoText: { fontSize: 32, fontWeight: '800', color: '#16a34a' },
    tagline: { fontSize: 13, color: '#64748b', marginTop: 4 },
    card: { backgroundColor: '#fff', borderRadius: 16, padding: 20, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 10, elevation: 2 },
    title: { fontSize: 20, fontWeight: '700', color: '#0f172a', marginBottom: 14 },
    label: { fontSize: 13, fontWeight: '600', color: '#334155', marginBottom: 6, marginTop: 10 },
    input: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 12, fontSize: 15 },
    roleRow: { flexDirection: 'row', gap: 8, marginBottom: 6 },
    roleBtn: { flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1', alignItems: 'center' },
    roleBtnActive: { backgroundColor: '#dcfce7', borderColor: '#16a34a' },
    roleText: { fontSize: 12, fontWeight: '600', color: '#475569' },
    roleTextActive: { color: '#16a34a' },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { paddingVertical: 5, paddingHorizontal: 10, borderRadius: 14, backgroundColor: '#e2e8f0' },
    chipActive: { backgroundColor: '#16a34a' },
    chipText: { fontSize: 11, color: '#334155' },
    chipTextActive: { color: '#fff', fontWeight: '600' },
    primaryBtn: { backgroundColor: '#16a34a', padding: 14, borderRadius: 10, alignItems: 'center', marginTop: 18 },
    primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
    agreeRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 14 },
    agreeText: { flex: 1, fontSize: 12, color: '#334155', lineHeight: 18 },
    agreeLink: { color: '#16a34a', fontWeight: '700', textDecorationLine: 'underline' },
    switchModeBtn: { marginTop: 14, alignItems: 'center' },
    switchModeText: { color: '#16a34a', fontWeight: '600', fontSize: 14 },
    logoContainer: {alignItems: 'center', marginBottom: 16,},
    logo: { width: 170, height: 170,},
});