// The top of a sheet after a scan or a check. A big icon and a title say what happened, so green or red is never the only sign.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C, R, S, t } from './theme';

export default function Result({ ok, title, children }: { ok: boolean; title: string; children?: React.ReactNode }) {
    const color = ok ? C.ink : C.cili;
    return (
        <View style={[s.box, { backgroundColor: ok ? C.leafTint : C.ciliTint }]} accessibilityLiveRegion="assertive">
            <Ionicons name={ok ? 'checkmark-circle' : 'close-circle'} size={56} color={color} />
            <Text style={[t.price, s.center, { color }]} accessibilityRole="header">{title}</Text>
            {children ? <Text style={[t.body, s.center]}>{children}</Text> : null}
        </View>
    );
}

const s = StyleSheet.create({
    box: { alignItems: 'center', gap: S.xs, borderRadius: R.card, padding: S.lg, marginBottom: S.lg },
    center: { textAlign: 'center' },
});
