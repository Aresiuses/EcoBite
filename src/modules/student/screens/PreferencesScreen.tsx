// UC-S02: Set dietary preferences, allergies, preferred campus hubs and alerts.
import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Alert } from 'react-native';
import { ALLERGEN_OPTIONS, CAMPUS_HUBS, DIETARY_OPTIONS } from '../constants';
import { StudentProfile } from '../types';
import { Button, C, Card, Chip, ChipRow, LoadingCards, S, SwitchRow, page, t } from '../../../ui';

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

    if (loading) return <View style={styles.container}><LoadingCards /></View>;

    return (
        <ScrollView contentContainerStyle={styles.container}>
            <View style={{ marginBottom: S.lg }}>
                <Text style={t.display} accessibilityRole="header">{profile?.full_name ?? 'Student'}</Text>
                <Text style={t.body}>{profile?.email}</Text>
                {profile?.desasiswa ? <Text style={t.body}>Desasiswa {profile.desasiswa}</Text> : null}
            </View>

            <Section title="Dietary requirements" hint="Your feed only shows food that meets these.">
                {DIETARY_OPTIONS.map((d) => (
                    <Chip key={d} label={d} active={diet.includes(d)} onPress={() => setDiet(toggle(diet, d))} />
                ))}
            </Section>

            <Section title="Allergies" hint="Listings containing these are flagged and need extra confirmation to reserve.">
                {ALLERGEN_OPTIONS.map((a) => (
                    <Chip key={a} label={a} tone="red" active={allergies.includes(a)} onPress={() => setAllergies(toggle(allergies, a))} />
                ))}
            </Section>

            <Section title="Preferred pickup hubs" hint="Leave empty to hear about every hub on campus.">
                {CAMPUS_HUBS.map((h) => (
                    <Chip key={h} label={h} active={hubs.includes(h)} onPress={() => setHubs(toggle(hubs, h))} />
                ))}
            </Section>

            <Card>
                <SwitchRow
                    label="New drop alerts" hint="Get alerted when a matching surplus drop goes live."
                    value={notify} onChange={setNotify}
                />
            </Card>

            <Button label="Save preferences" onPress={handleSave} loading={saving} />
        </ScrollView>
    );
}

function Section({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
    return (
        <Card>
            <Text style={t.title} accessibilityRole="header">{title}</Text>
            <Text style={[t.body, { color: C.inkSoft, marginBottom: S.md }]}>{hint}</Text>
            <ChipRow>{children}</ChipRow>
        </Card>
    );
}

const styles = StyleSheet.create({
    container: { ...page, padding: S.lg, paddingBottom: S.xxl },
});
