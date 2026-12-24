// Small shared pieces: tags, icon lines, notices, number rows, empty and loading states.
import React from 'react';
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { IconName } from './Button';
import { C, R, S, t } from './theme';

const TONES = {
    good: { bg: C.leafTint, fg: C.ink },
    neutral: { bg: C.ground, fg: C.ink },
    warning: { bg: C.kunyitTint, fg: C.kunyitText },
    danger: { bg: C.ciliTint, fg: C.cili },
    onTray: { bg: C.card, fg: C.ink },
} as const;
export type Tone = keyof typeof TONES;

/** A short fact or a status. Always words; the colour only supports them. */
export function Tag({ label, tone = 'neutral', icon }: { label: string; tone?: Tone; icon?: IconName }) {
    const c = TONES[tone];
    return (
        <View style={[s.tag, { backgroundColor: c.bg }]}>
            {icon ? <Ionicons name={icon} size={14} color={c.fg} /> : null}
            <Text style={[t.smallStrong, { color: c.fg, flexShrink: 1 }]}>{label}</Text>
        </View>
    );
}

export function TagRow({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
    return <View style={[s.tagRow, style]}>{children}</View>;
}

/** Icon + words that say what a card is, e.g. a ticket with "Your meal". */
export function CardLabel({ icon, label, right }: { icon: IconName; label: string; right?: React.ReactNode }) {
    return (
        <View style={s.cardLabel}>
            <Ionicons name={icon} size={22} color={C.ink} />
            <Text style={[t.strong, { flex: 1 }]}>{label}</Text>
            {right}
        </View>
    );
}

export function IconLine({ icon, children, color = C.ink }: { icon: IconName; children: React.ReactNode; color?: string }) {
    return (
        <View style={s.iconLine}>
            <Ionicons name={icon} size={18} color={color} style={{ marginTop: 2 }} />
            <Text style={[t.body, { flex: 1, color }]}>{children}</Text>
        </View>
    );
}

interface NoticeProps {
    icon: IconName;
    title: string;
    text?: string;
    tone?: 'plain' | 'warning' | 'danger' | 'ink';
    onPress?: () => void;
    live?: boolean; // read out as soon as it appears
}

export function Notice({ icon, title, text, tone = 'plain', onPress, live }: NoticeProps) {
    const bg = tone === 'warning' ? C.kunyitTint : tone === 'danger' ? C.ciliTint : tone === 'ink' ? C.ink : C.card;
    const fg = tone === 'warning' ? C.kunyitText : tone === 'danger' ? C.cili : tone === 'ink' ? C.card : C.ink;
    return (
        <Pressable
            onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLiveRegion={live ? 'polite' : undefined}
            style={({ pressed }) => [s.notice, { backgroundColor: bg }, pressed && { opacity: 0.75 }]}
        >
            <Ionicons name={icon} size={22} color={fg} />
            <View style={{ flex: 1 }}>
                <Text style={[t.strong, { color: fg }]}>{title}</Text>
                {text ? <Text style={[t.small, { color: tone === 'ink' ? C.card : C.ink }]}>{text}</Text> : null}
            </View>
            {onPress && tone !== 'ink' ? <Ionicons name="chevron-forward" size={20} color={fg} style={{ alignSelf: 'center' }} /> : null}
        </Pressable>
    );
}

export function StatRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
    return (
        <View style={[s.stat, !last && { borderBottomWidth: 1, borderBottomColor: C.line }]}>
            <Text style={[t.body, { flex: 1 }]}>{label}</Text>
            <Text style={t.button}>{value}</Text>
        </View>
    );
}

/** A plain progress or comparison bar. Its number is always written next to it. Never the bitten TimeStrip. */
export function PlainBar({ share, tone = 'good' }: { share: number; tone?: 'good' | 'warning' | 'danger' }) {
    return (
        <View style={[s.bar, tone !== 'good' && { backgroundColor: C.line }]} importantForAccessibility="no" aria-hidden>
            <View style={[s.barFill, tone !== 'good' && { backgroundColor: tone === 'danger' ? C.cili : C.kunyit }, { width: `${Math.min(1, Math.max(0, share)) * 100}%` }]} />
        </View>
    );
}

export function EmptyState({ title, text }: { title: string; text?: string }) {
    return (
        <View style={s.empty}>
            <Text style={t.title}>{title}</Text>
            {text ? <Text style={[t.body, { color: C.inkSoft }]}>{text}</Text> : null}
        </View>
    );
}

/** Grey shapes in the place of the cards that are loading. */
export function LoadingCards({ count = 3 }: { count?: number }) {
    return (
        <View accessibilityRole="progressbar" accessibilityLabel="Loading">
            {Array.from({ length: count }, (_, i) => (
                <View key={i} style={s.skeleton}>
                    <View style={[s.bone, { width: '65%', height: 22 }]} />
                    <View style={[s.bone, { width: '45%', height: 14 }]} />
                    <View style={[s.bone, { width: '100%', height: 18, borderRadius: 9 }]} />
                    <View style={[s.bone, { width: '100%', height: 48, borderRadius: R.control }]} />
                </View>
            ))}
        </View>
    );
}

const s = StyleSheet.create({
    tag: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: R.tag, paddingHorizontal: S.sm, paddingVertical: 3, maxWidth: '100%' },
    tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    cardLabel: { flexDirection: 'row', alignItems: 'center', gap: S.sm, marginBottom: S.md },
    iconLine: { flexDirection: 'row', gap: S.sm, marginTop: S.xs },
    notice: { flexDirection: 'row', gap: S.md, borderRadius: R.control, padding: S.md, marginBottom: S.md, minHeight: 48 },
    stat: { flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: 44 },
    bar: { height: 8, borderRadius: 4, backgroundColor: C.leafTint, overflow: 'hidden' },
    barFill: { height: 8, borderRadius: 4, backgroundColor: C.leaf },
    empty: { paddingVertical: S.xl, gap: S.xs },
    skeleton: { backgroundColor: C.card, borderRadius: R.card, padding: S.lg, marginBottom: S.md, gap: S.md },
    bone: { backgroundColor: C.ground, borderRadius: R.tag },
});
