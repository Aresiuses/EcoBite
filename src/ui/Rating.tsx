// Star ratings. The number is always written, so the stars are never the only signal.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PlainBar } from './Bits';
import { C, S, t } from './theme';

const JOIN = '\u00A0'; // a space that never breaks, so "(★ 5.0)" moves to the next line as one piece

/** "Ayam Gepuk Lazat (★ 4.0)". Leave rating out while it is not known; null means nobody has rated yet. */
export function StallName({ name, rating }: { name: string; rating?: number | null }) {
    const label = rating === undefined ? name : rating === null ? `${name}, no ratings yet` : `${name}, rated ${rating.toFixed(1)} out of 5`;
    return (
        <Text style={t.strong} accessibilityLabel={label}>
            {name}
            {rating === null ? <Text style={[t.small, { color: C.inkSoft }]}> (no ratings yet)</Text> : null}
            {typeof rating === 'number' ? <Text> (<Ionicons name="star" size={14} color={C.ink} />{`${JOIN}${rating.toFixed(1)}`})</Text> : null}
        </Text>
    );
}

export function Stars({ value, size = 16 }: { value: number; size?: number }) {
    return (
        <View style={{ flexDirection: 'row' }} accessible accessibilityLabel={`${value} out of 5 stars`}>
            {[1, 2, 3, 4, 5].map((n) => <Ionicons key={n} name={n <= value ? 'star' : 'star-outline'} size={size} color={C.ink} />)}
        </View>
    );
}

/** The average in large type, then how many people gave each number of stars. */
export function RatingSummary({ average, ratings, stars }: { average: number; ratings: number; stars: number[] }) {
    return (
        <View>
            <View style={s.head}>
                <Text style={t.display}>{average.toFixed(1)}</Text>
                <View>
                    <Stars value={Math.round(average)} size={20} />
                    <Text style={[t.small, { color: C.inkSoft }]}>{ratings} {ratings === 1 ? 'rating' : 'ratings'}</Text>
                </View>
            </View>
            {stars.map((count, i) => (
                <View key={i} style={s.row} accessible accessibilityLabel={`${5 - i} stars: ${count}`}>
                    <Text style={[t.body, s.label]}>{5 - i} star{i === 4 ? '' : 's'}</Text>
                    <View style={{ flex: 1 }}><PlainBar share={count / Math.max(1, ratings)} /></View>
                    <Text style={[t.strong, s.count]}>{count}</Text>
                </View>
            ))}
        </View>
    );
}

const s = StyleSheet.create({
    head: { flexDirection: 'row', alignItems: 'center', gap: S.md, marginBottom: S.md },
    row: { flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: 28 },
    label: { width: 54 },
    count: { width: 28, textAlign: 'right' },
});
