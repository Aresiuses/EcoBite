import React from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C, R, S, t } from './theme';

export type IconName = keyof typeof Ionicons.glyphMap;

interface Props {
    label: string;
    onPress?: () => void;
    /** main: the one thing to do. outline: second choice. quiet: text only. danger: red.
     *  outlineDanger: the choice that punishes, next to a green main button. */
    kind?: 'main' | 'outline' | 'quiet' | 'danger' | 'outlineDanger' | 'quietDanger';
    icon?: IconName;
    onTray?: boolean; // sits on the yellow card, where green text would be too weak
    /** Looks unavailable but can still be pressed, so that pressing it explains why. */
    unavailable?: boolean;
    loading?: boolean;
    disabled?: boolean;
    style?: StyleProp<ViewStyle>;
}

export default function Button({ label, onPress, kind = 'main', icon, onTray, unavailable, loading, disabled, style }: Props) {
    const filled = kind === 'main' || kind === 'danger';
    const outlined = kind === 'outline' || kind === 'outlineDanger';
    const color = unavailable ? C.inkSoft : filled ? C.card
        : kind === 'quietDanger' || kind === 'outlineDanger' ? (onTray ? C.ciliOnTray : C.cili)
            : onTray ? C.ink : C.action;
    const shownIcon = unavailable ? 'lock-closed-outline' : icon;
    return (
        <Pressable
            onPress={onPress}
            disabled={disabled || loading}
            accessibilityRole="button"
            accessibilityLabel={unavailable ? `${label}, unavailable` : label}
            accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }} aria-busy={!!loading}
            style={({ pressed }) => [
                s.base,
                kind === 'main' && { backgroundColor: C.action },
                kind === 'danger' && { backgroundColor: C.cili },
                outlined && { borderColor: color },
                !filled && !outlined && s.quiet,
                unavailable && { backgroundColor: C.ground, borderColor: C.field },
                disabled && !loading && { opacity: 0.5 },
                pressed && { opacity: 0.75 },
                style,
            ]}
        >
            {loading ? <ActivityIndicator color={color} /> : (
                <>
                    {shownIcon ? <Ionicons name={shownIcon} size={20} color={color} /> : null}
                    <Text style={[filled || outlined ? t.button : t.strong, s.label, { color }]}>{label}</Text>
                </>
            )}
        </Pressable>
    );
}

const s = StyleSheet.create({
    base: {
        minHeight: 48, borderRadius: R.control, borderWidth: 1.5, borderColor: 'transparent',
        paddingHorizontal: S.lg, paddingVertical: S.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: S.sm,
    },
    quiet: { minHeight: 44, paddingHorizontal: S.xs },
    label: { textAlign: 'center', flexShrink: 1 },
});
