// Everything you pick from: chips, checkbox, radio, switch, segments and the stepper.
import React from 'react';
import { Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { IconName } from './Button';
import { C, R, S, page, t } from './theme';

// The browser version of Switch has its own colour for the "on" knob (teal by default)
const WEB_THUMB = Platform.OS === 'web' ? { activeThumbColor: C.card } : null;

interface ChipProps {
    label: string;
    active: boolean;
    onPress: () => void;
    tone?: 'green' | 'red';
    icon?: IconName;
}

export function Chip({ label, active, onPress, tone = 'green', icon }: ChipProps) {
    const color = active ? C.card : C.ink;
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected: active }}
            aria-pressed={active}
            style={({ pressed }) => [
                s.chip,
                active && { backgroundColor: tone === 'red' ? C.cili : C.ink, borderColor: tone === 'red' ? C.cili : C.ink },
                pressed && { opacity: 0.75 },
            ]}
        >
            {icon ? <Ionicons name={icon} size={18} color={color} /> : null}
            <Text style={[t.strong, { color }]}>{label}</Text>
        </Pressable>
    );
}

export function ChipRow({ children }: { children: React.ReactNode }) {
    return <View style={s.chipRow}>{children}</View>;
}

interface TickProps {
    on: boolean;
    onPress: () => void;
    label: string;              // read out by screen readers
    children?: React.ReactNode; // shown instead of the label, e.g. text with links
}

export function Checkbox({ on, onPress, label, children }: TickProps) {
    return (
        <Pressable style={s.tick} onPress={onPress} accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: on }} aria-checked={on}>
            <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={on ? C.action : C.field} />
            <View style={{ flex: 1 }}>{children ?? <Text style={t.body}>{label}</Text>}</View>
        </Pressable>
    );
}

export function Radio({ on, onPress, label, icon }: TickProps & { icon?: IconName }) {
    return (
        <Pressable
            style={[s.radio, on && { borderColor: C.ink }]}
            onPress={onPress} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: on }} aria-checked={on}
        >
            <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? C.ink : C.field} />
            <Text style={[on ? t.strong : t.body, { flex: 1 }]}>{label}</Text>
            {icon ? <Ionicons name={icon} size={20} color={on ? C.ink : C.inkSoft} /> : null}
        </Pressable>
    );
}

export function SwitchRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
    return (
        <View style={s.switchRow}>
            <View style={{ flex: 1 }}>
                <Text style={t.strong}>{label}</Text>
                {hint ? <Text style={[t.small, { color: C.inkSoft }]}>{hint}</Text> : null}
            </View>
            <Switch value={value} onValueChange={onChange} accessibilityLabel={label} trackColor={{ true: C.action, false: C.field }} thumbColor={C.card} {...WEB_THUMB} />
        </View>
    );
}

interface SegmentsProps<K extends string> {
    items: { key: K; label: string }[];
    value: K;
    onChange: (key: K) => void;
}

/** Tabs inside one screen. */
export function Segments<K extends string>({ items, value, onChange }: SegmentsProps<K>) {
    return (
        <View style={s.segments} accessibilityRole="tablist">
            {items.map((i) => {
                const on = i.key === value;
                return (
                    <Pressable key={i.key} style={[s.segment, on && { backgroundColor: C.ink }]} onPress={() => onChange(i.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} aria-selected={on}>
                        <Text numberOfLines={1} style={[t.smallStrong, { color: on ? C.card : C.ink }]}>{i.label}</Text>
                    </Pressable>
                );
            })}
        </View>
    );
}

/** Segments that stay in place above a scrolling screen. The line shows where the cards slide under. */
export function SegmentsHeader<K extends string>(props: SegmentsProps<K>) {
    return <View style={s.segmentsHeader}><View style={[page, { paddingHorizontal: S.lg }]}><Segments {...props} /></View></View>;
}

export function Stepper({ label, value, onLess, onMore, lessDisabled, moreDisabled }: {
    label: string; value: number | string; onLess: () => void; onMore: () => void; lessDisabled?: boolean; moreDisabled?: boolean;
}) {
    const btn = (icon: IconName, name: string, press: () => void, off?: boolean) => (
        <Pressable style={[s.step, off && { opacity: 0.5 }]} onPress={press} disabled={off} accessibilityRole="button" accessibilityLabel={`${name}: ${label}`}>
            <Ionicons name={icon} size={22} color={C.action} />
        </Pressable>
    );
    return (
        <View style={s.stepper}>
            {btn('remove', 'Less', onLess, lessDisabled)}
            <Text style={[t.title, { minWidth: 32, textAlign: 'center' }]}>{value}</Text>
            {btn('add', 'More', onMore, moreDisabled)}
        </View>
    );
}

const s = StyleSheet.create({
    chip: {
        minHeight: 44, minWidth: 48, paddingHorizontal: S.md + 2, borderRadius: R.pill, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.card,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: S.sm },
    tick: { flexDirection: 'row', gap: S.md, minHeight: 44, paddingVertical: S.sm },
    radio: {
        flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: 52, paddingHorizontal: S.md, paddingVertical: S.sm, marginBottom: S.sm,
        backgroundColor: C.card, borderRadius: R.control, borderWidth: 1.5, borderColor: C.line,
    },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: 44 },
    segmentsHeader: { backgroundColor: C.ground, paddingTop: S.xs, paddingBottom: S.md, borderBottomWidth: 1, borderBottomColor: C.line },
    segments: { flexDirection: 'row', backgroundColor: C.card, borderRadius: R.control, padding: S.xs, gap: S.xs },
    segment: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: S.xs },
    stepper: { flexDirection: 'row', alignItems: 'center', gap: S.sm },
    step: { width: 48, height: 48, borderRadius: R.control, borderWidth: 1.5, borderColor: C.action, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
});
