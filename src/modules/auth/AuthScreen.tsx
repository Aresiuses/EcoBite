import React, { useState } from 'react';
import { View, Text, StyleSheet, Alert, KeyboardAvoidingView, Platform, ScrollView, Image } from 'react-native';
import { supabase } from '../../lib/supabase';
import LegalDocModal from '../membership/components/LegalDocModal';
import { LegalDocId } from '../membership/legalContent';
import { Button, C, Card, Checkbox, Chip, ChipRow, Field, Radio, S, t } from '../../ui';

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
                <Image
                    source={require('../../../assets/ecobite-logo-small.png')}
                    style={styles.logo}
                    resizeMode="contain"
                    accessibilityLabel="EcoBite"
                />

                <Card style={styles.card}>
                    <Text style={t.display} accessibilityRole="header">{isLogin ? 'Welcome Back' : 'Create an Account'}</Text>

                    {!isLogin && (
                        <>
                            <View>
                                <Text style={[t.strong, styles.label]}>I am registering as a:</Text>
                                <Radio label="Cafeteria Vendor / Host" on={role === 'vendor'} onPress={() => setRole('vendor')} />
                                <Radio label="USM Student" on={role === 'student'} onPress={() => setRole('student')} />
                            </View>

                            <Field
                                label="Full Name"
                                placeholder="e.g., Ali bin Abu"
                                value={fullName}
                                onChangeText={setFullName}
                            />

                            {role === 'student' && (
                                <View>
                                    <Text style={[t.strong, styles.label]}>Residential College (Desasiswa)</Text>
                                    <ChipRow>
                                        {DESASISWA_LIST.map((item) => (
                                            <Chip key={item} label={item} active={desasiswa === item} onPress={() => setDesasiswa(item)} />
                                        ))}
                                    </ChipRow>
                                </View>
                            )}
                        </>
                    )}

                    <Field
                        label="Email Address"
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

                    <Field
                        label="Password"
                        placeholder="Minimum 6 characters"
                        secureTextEntry
                        value={password}
                        onChangeText={setPassword}
                    />

                    {!isLogin && (
                        <Checkbox
                            on={agreed}
                            onPress={() => setAgreed(!agreed)}
                            label="I agree to the Terms & Conditions, User Agreement, Disclaimer and Privacy Notice."
                        >
                            <Text style={t.body}>
                                I agree to the{' '}
                                <Text style={styles.link} onPress={() => setLegalDoc('terms')}>Terms & Conditions</Text>,{' '}
                                <Text style={styles.link} onPress={() => setLegalDoc('agreement')}>User Agreement</Text>,{' '}
                                <Text style={styles.link} onPress={() => setLegalDoc('disclaimer')}>Disclaimer</Text> and{' '}
                                <Text style={styles.link} onPress={() => setLegalDoc('privacy')}>Privacy Notice</Text>.
                            </Text>
                        </Checkbox>
                    )}

                    <Button label={isLogin ? 'Log In' : 'Sign Up'} onPress={handleAuth} loading={loading} />
                    <Button
                        kind="quiet"
                        label={isLogin ? "Don't have an account? Sign Up" : 'Already have an account? Log In'}
                        onPress={() => setIsLogin(!isLogin)}
                    />
                </Card>
            </ScrollView>
            <LegalDocModal docId={legalDoc} onClose={() => setLegalDoc(null)} />
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: { flexGrow: 1, backgroundColor: C.ground, justifyContent: 'center', padding: S.lg },
    logo: { width: 136, height: 204, alignSelf: 'center', marginBottom: S.lg },
    card: { width: '100%', maxWidth: 440, alignSelf: 'center', gap: S.lg },
    label: { marginBottom: S.sm },
    link: { color: C.action, textDecorationLine: 'underline' },
});
