// v1.1 (supervisor feedback #4): Desasiswa ranking card for the student Feed.
// Your desasiswa's rank, the gap to the next place, and the current top 3.
// Tapping it opens the full leaderboard (Impact -> Ranks).
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { C, Card, CardLabel, S, Tag, t } from '../../../ui';
import { DesasiswaRace, gramsPerResident } from '../useDesasiswaRace';

interface Props {
    race: DesasiswaRace;
    myDesasiswa: string | null;
    onPress: () => void;          // open the full leaderboard
}

export default function DesasiswaTeaser({ race, myDesasiswa, onPress }: Props) {
    const { ranked } = race;
    // Hidden until loaded, and when nobody has rescued anything yet (nothing to compete on).
    if (ranked.length === 0) return null;

    const myIndex = myDesasiswa ? ranked.findIndex((r) => r.desasiswa === myDesasiswa) : -1;
    const mine = myIndex >= 0 ? ranked[myIndex] : null;
    const ahead = myIndex > 0 ? ranked[myIndex - 1] : null;

    let headline: string;
    let sub: string;
    if (!mine) {
        headline = `${ranked[0].desasiswa} leads the Desasiswa race`;
        sub = 'Rescue a meal to help your desasiswa climb.';
    } else if (myIndex === 0) {
        const second = ranked[1];
        headline = `${mine.desasiswa} is #1 on campus!`;
        sub = second
            ? `Ahead of ${second.desasiswa} by ${gramsPerResident(mine.co2_per_resident_kg - second.co2_per_resident_kg)} per resident. Keep it up.`
            : 'Keep rescuing to stay on top.';
    } else {
        headline = `${mine.desasiswa} is #${myIndex + 1} of ${ranked.length}`;
        sub = ahead
            ? `${gramsPerResident(ahead.co2_per_resident_kg - mine.co2_per_resident_kg)} CO₂e per resident behind ${ahead.desasiswa}.`
            : '';
    }

    return (
        <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => pressed && { opacity: 0.75 }}>
            <Card>
                <CardLabel icon="trophy-outline" label="Desasiswa race" />
                <Text style={t.title}>{headline}</Text>
                {!!sub && <Text style={t.body}>{sub}</Text>}

                <View style={styles.list}>
                    {ranked.slice(0, 3).map((r, i) => {
                        const isMine = r.desasiswa === myDesasiswa;
                        return (
                            <View key={r.desasiswa} style={styles.row}>
                                <Text style={[t.button, styles.rank]}>{i + 1}</Text>
                                <Text style={[isMine ? t.strong : t.body, { flexShrink: 1 }]}>{r.desasiswa}</Text>
                                {isMine ? <Tag label="Yours" tone="good" /> : null}
                                <Text style={[t.body, styles.value]}>{gramsPerResident(r.co2_per_resident_kg)}</Text>
                            </View>
                        );
                    })}
                </View>

                <Text style={[t.strong, { color: C.action }]}>See full leaderboard</Text>
            </Card>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    list: { marginVertical: S.md },
    row: { flexDirection: 'row', alignItems: 'center', gap: S.sm, minHeight: 40, borderTopWidth: 1, borderTopColor: C.line },
    rank: { width: 20 },
    value: { flex: 1, textAlign: 'right' },
});
