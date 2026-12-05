// UC-S02: Set dietary preferences, allergies, preferred campus hubs and alerts.
import React, { useEffect, useState } from 'react';
import {
    View, Text, ScrollView, StyleSheet, Switch,
    TouchableOpacity, ActivityIndicator, Alert,
} from 'react-native';
import Chip from '../components/Chip';
import { ALLERGEN_OPTIONS, CAMPUS_HUBS, COLORS, DIETARY_OPTIONS } from '../constants';
import { StudentProfile } from '../types';

interface Props {
    profile: StudentProfile | null;
    loading: boolean;
    save: (changes: Partial<StudentProfile>) => Promise<{ error: string | null }>;
}

function toggle(list: string[], item: string): string[] {
    return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

export default function PreferencesScreen({ profile, loading, save }: Props) {
    const [diet, setDiet] = useState<string[]>([]);
    const [allergies, setAllergies] = useState<string[]>([]);
    const [hubs, setHubs] = useState<string[]>([]);
    const [notify, setNotify] = useState(true);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!profile) return;
        setDiet(profile.dietary_prefs ?? []);
        setAllergies(profile.allergies ?? []);
        setHubs(profile.preferred_hubs ?? []);
        setNotify(profile.notify_new_drops ?? true);
    }, [profile]);

    async function handleSave() {
        setSaving(true);
        const { error } = await save({
            dietary_prefs: diet,
            allergies,
            preferred_hubs: hubs,
            notify_new_drops: notify,
        });
        setSaving(false);
        if (error) Alert.alert('Could not save', error);
        else Alert.alert('Saved', 'Your preferences are updated. Your feed and alerts now use them.');
    }

    if (loading) {
        return <ActivityIndicator style={{ marginTop: 40 }} color={COLORS.green} />;
    }

    return (
        <ScrollView contentContainerStyle={styles.container}>
            <View style={styles.card}>
                <Text style={styles.name}>{profile?.full_name ?? 'Student'}</Text>
                <Text style={styles.sub}>{profile?.email}</Text>
                {profile?.desasiswa ? <Text style={styles.sub}>Desasiswa {profile.desasiswa}</Text> : null}
            </View>

            <View style={styles.card}>
                <Text style={styles.section}>Dietary requirements</Text>
                <Text style={styles.hint}>Your feed only shows food that meets these.</Text>
                <View style={styles.row}>
                    {DIETARY_OPTIONS.map((d) => (
                        <Chip key={d} label={d} active={diet.includes(d)} onPress={() => setDiet(toggle(diet, d))} />
                    ))}
                </View>
            </View>

            <View style={styles.card}>
                <Text style={styles.section}>Allergies</Text>
                <Text style={styles.hint}>Listings containing these are flagged and need extra confirmation to reserve.</Text>
                <View style={styles.row}>
                    {ALLERGEN_OPTIONS.map((a) => (
                        <Chip
                            key={a}
                            label={a}
                            tone="red"
                            active={allergies.includes(a)}
                            onPress={() => setAllergies(toggle(allergies, a))}
                        />
                    ))}
                </View>
            </View>

            <View style={styles.card}>
                <Text style={styles.section}>Preferred pickup hubs</Text>
                <Text style={styles.hint}>Leave empty to hear about every hub on campus.</Text>
                <View style={styles.row}>
                    {CAMPUS_HUBS.map((h) => (
                        <Chip key={h} label={h} active={hubs.includes(h)} onPress={() => setHubs(toggle(hubs, h))} />
                    ))}
                </View>
            </View>

            <View style={[styles.card, styles.switchRow]}>
                <View style={{ flex: 1 }}>
                    <Text style={styles.section}>New drop alerts</Text>
                    <Text style={styles.hint}>Get alerted when a matching surplus drop goes live.</Text>
                </View>
                <Switch
                    value={notify}
                    onValueChange={setNotify}
                    trackColor={{ true: COLORS.green, false: COLORS.border }}
                />
            </View>

            <TouchableOpacity style={styles.saveBtn} onPress={handleSave} disabled={saving}>
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save Preferences</Text>}
            </TouchableOpacity>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { padding: 16, paddingBottom: 40, backgroundColor: COLORS.bg },
    card: {
        backgroundColor: COLORS.card,
        borderRadius: 12,
        padding: 16,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: COLORS.border,
    },
    name: { fontSize: 18, fontWeight: '800', color: COLORS.text },
    sub: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
    section: { fontSize: 15, fontWeight: '700', color: COLORS.text },
    hint: { fontSize: 12, color: COLORS.muted, marginTop: 2, marginBottom: 10 },
    row: { flexDirection: 'row', flexWrap: 'wrap' },
    switchRow: { flexDirection: 'row', alignItems: 'center' },
    saveBtn: { backgroundColor: COLORS.green, padding: 14, borderRadius: 10, alignItems: 'center', marginTop: 4 },
    saveText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
