import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { C, R, S } from './theme';

interface Props {
    children: React.ReactNode;
    /** tray: a meal that is mine. outlined: another student's Tapau run. */
    tone?: 'plain' | 'tray' | 'outlined';
    bitten?: boolean; // only for a meal that was collected (DESIGN.md, section 2)
    style?: StyleProp<ViewStyle>;
}

export default function Card({ children, tone = 'plain', bitten, style }: Props) {
    return (
        <View style={[s.card, tone === 'tray' && { backgroundColor: C.tray }, tone === 'outlined' && s.outlined, style]}>
            {children}
            {bitten ? (
                <View style={s.corner}>
                    <View style={[s.bite, { right: 24, top: -16 }]} />
                    <View style={[s.bite, { right: 4, top: -10 }]} />
                    <View style={[s.bite, { right: -13, top: 8 }]} />
                </View>
            ) : null}
        </View>
    );
}

const s = StyleSheet.create({
    card: { backgroundColor: C.card, borderRadius: R.card, padding: S.lg, marginBottom: S.md, overflow: 'hidden' },
    outlined: { borderWidth: 2, borderColor: C.ink, padding: S.lg - 2 },
    corner: { position: 'absolute', top: 0, right: 0, width: 60, height: 44, pointerEvents: 'none' },
    bite: { position: 'absolute', width: 28, height: 28, borderRadius: 14, backgroundColor: C.ground },
});
