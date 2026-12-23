// The slim row above the food: my desasiswa's place in the race, and a Pay Forward link.
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DesasiswaRace, gramsPerResident } from '../../sustainability/useDesasiswaRace';
import { C, R, S, t } from '../../../ui';

interface Props {
    race: DesasiswaRace;
    myDesasiswa: string | null;
    onOpenRanks?: () => void;
    onOpenPayForward?: () => void;
}

// Two lines in total. If the phone's text size is set larger, a line shrinks to fit instead of being cut off.
const ONE_LINE = Platform.OS === 'web' ? null : { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.6 };

const PLACE = ['1st', '2nd', '3rd'];
const place = (index: number) => PLACE[index] ?? `${index + 1}th`; // there are only 8 desasiswa

export default function CampusRow({ race, myDesasiswa, onOpenRanks, onOpenPayForward }: Props) {
    if (!onOpenRanks && !onOpenPayForward) return null;
    const index = race.ranked.findIndex((r) => r.desasiswa === myDesasiswa);
    const shown = race.ranked[index >= 0 ? index : 0];
    const title = !shown ? 'Desasiswa race' : index >= 0 ? `${shown.desasiswa} is ${place(index)}` : `${shown.desasiswa} leads`;
    const detail = shown ? `${gramsPerResident(shown.co2_per_resident_kg)} CO₂e per resident`
        : race.loading ? 'Loading' : 'See the ranking';

    return (
        <View style={s.row}>
            {onOpenRanks ? (
                <Pressable
                    style={({ pressed }) => [s.part, { flex: 1 }, pressed && { opacity: 0.6 }]}
                    onPress={onOpenRanks} accessibilityRole="button" accessibilityLabel={`Desasiswa race. ${title}, ${detail}`}
                >
                    <Ionicons name="trophy-outline" size={20} color={C.ink} />
                    <View style={{ flex: 1 }}>
                        <Text {...ONE_LINE} style={t.strong}>{title}</Text>
                        <Text {...ONE_LINE} style={[t.small, { color: C.inkSoft }]}>{detail}</Text>
                    </View>
                </Pressable>
            ) : null}
            {onOpenPayForward ? (
                <Pressable
                    style={({ pressed }) => [s.part, onOpenRanks && s.divided, pressed && { opacity: 0.6 }]}
                    onPress={onOpenPayForward} accessibilityRole="button"
                >
                    <Ionicons name="heart-outline" size={20} color={C.action} />
                    <Text style={[t.strong, { color: C.action }]}>Pay Forward</Text>
                </Pressable>
            ) : null}
        </View>
    );
}

const s = StyleSheet.create({
    row: { flexDirection: 'row', backgroundColor: C.card, borderRadius: R.control, marginBottom: S.md },
    part: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 56, paddingHorizontal: 10, paddingVertical: S.xs },
    divided: { borderLeftWidth: 1, borderLeftColor: C.line },
});
