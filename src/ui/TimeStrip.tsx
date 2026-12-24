// The bite: a bar that gets eaten as pickup time runs out. The time is always written next to it.
import React, { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useCountdown } from '../modules/food-safety/hooks/useCountdown';
import { C, S, t } from './theme';

const URGENT_MIN = 30; // minutes left when the strip turns orange

/** "25 min left", "1 h 10 min left", "Expired" */
export function timeWords(msLeft: number): string {
    if (msLeft <= 0) return 'Expired';
    const mins = Math.floor(msLeft / 60000);
    if (mins < 1) return 'Less than 1 min left';
    if (mins < 60) return `${mins} min left`;
    const rest = mins % 60;
    return `${Math.floor(mins / 60)} h${rest ? ` ${rest} min` : ''} left`;
}

interface Props {
    from: string;   // when the time started (created_at)
    until: string;  // the deadline
    note?: string;  // shown on the right, e.g. "3 portions left"
    onTray?: boolean;
    onExpire?: () => void; // called once when the time runs out while it is on screen
}

export default function TimeStrip({ from, until, note, onTray, onExpire }: Props) {
    const left = useCountdown(until);
    const expired = left === 0;
    const latest = useRef(onExpire);
    useEffect(() => { latest.current = onExpire; });
    useEffect(() => { if (expired) latest.current?.(); }, [expired]);
    const total = new Date(until).getTime() - new Date(from).getTime();
    const share = total > 0 ? Math.min(1, left / total) : 0;
    const urgent = left < URGENT_MIN * 60000;
    const fill = onTray ? C.ink : urgent ? C.kunyit : C.leaf;
    const track = onTray ? C.trayTint : urgent ? C.kunyitTint : C.leafTint;
    const words = timeWords(left);
    return (
        <View>
            <View style={s.row}>
                <Text style={[t.strong, urgent && !onTray && { color: C.kunyitText }]}>{words}</Text>
                {note ? <Text style={[t.body, s.note]}>{note}</Text> : null}
            </View>
            <View style={[s.track, { backgroundColor: track }]} importantForAccessibility="no" aria-hidden>
                {left > 0 ? (
                    <View style={[s.fill, { width: `${Math.max(9, share * 100)}%`, backgroundColor: fill }]}>
                        {share < 0.985 ? (
                            <>
                                <View style={[s.bite, { top: -7, backgroundColor: track }]} />
                                <View style={[s.bite, { top: 6, backgroundColor: track }]} />
                            </>
                        ) : null}
                    </View>
                ) : null}
            </View>
        </View>
    );
}

const s = StyleSheet.create({
    row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: S.md, marginBottom: S.xs },
    note: { textAlign: 'right' },
    track: { height: 18, borderRadius: 9, overflow: 'hidden' },
    fill: { height: 18 },
    bite: { position: 'absolute', right: -7, width: 18, height: 18, borderRadius: 9 },
});
