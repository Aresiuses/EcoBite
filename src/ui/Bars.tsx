// The app's top bar and bottom tabs, used by students and vendors.
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';
import type { IconName } from './Button';
import { C, S, t } from './theme';

/** The logo made simple enough for a small size: lunchbox, smile, bitten leaf. */
export function Mark({ size = 36, onInk }: { size?: number; onInk?: boolean }) {
    const line = { stroke: C.ink, strokeWidth: 2.5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
    const edge = { ...line, stroke: onInk ? C.card : C.ink }; // on the dark admin menu a dark outline would vanish
    return (
        <Svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
            <Path d="M20 21C16 9 26 4 33 4.5a4 4 0 0 0 5 4 4 4 0 0 0 4.5 4C43 19 37 24 28 23Z" fill={C.leaf} {...edge} />
            <Path d="M5 21h38l-3 19a5 5 0 0 1-5 4H13a5 5 0 0 1-5-4Z" fill="#FAC264" {...edge} />
            <Path d="M14 31q2.500-3 5 0M29 31q2.500-3 5 0M20 35q4 4 8 0" fill="none" {...line} />
        </Svg>
    );
}

export function TopBar({ title, email, onLogout }: { title: string; email?: string; onLogout: () => void }) {
    return (
        <View style={s.top}>
            <Mark />
            <View style={{ flex: 1 }}>
                <Text style={t.title} numberOfLines={1}>{title}</Text>
                <Text style={[t.small, { color: C.inkSoft }]} numberOfLines={1}>{email}</Text>
            </View>
            <Pressable onPress={onLogout} style={({ pressed }) => [s.logout, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel="Log Out">
                <Ionicons name="log-out-outline" size={20} color={C.inkSoft} />
                <Text style={[t.smallStrong, { color: C.inkSoft }]}>Log Out</Text>
            </Pressable>
        </View>
    );
}

export interface TabConfig<K extends string> {
    key: K;
    label: string;
    activeIcon: IconName;
    inactiveIcon: IconName;
}

export function TabBar<K extends string>({ tabs, activeTab, onChange }: { tabs: TabConfig<K>[]; activeTab: K; onChange: (key: K) => void }) {
    return (
        <View style={s.tabs} accessibilityRole="tablist">
            {tabs.map((tab) => {
                const on = tab.key === activeTab;
                return (
                    <Pressable
                        key={tab.key} style={s.tab} onPress={() => onChange(tab.key)}
                        accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected: on }} aria-selected={on}
                    >
                        <View style={[s.tabIcon, on && { backgroundColor: C.leafTint }]}>
                            <Ionicons name={on ? tab.activeIcon : tab.inactiveIcon} size={22} color={on ? C.ink : C.inkSoft} />
                        </View>
                        <Text numberOfLines={1} style={[t.tab, on && s.tabOn]}>{tab.label}</Text>
                    </Pressable>
                );
            })}
        </View>
    );
}

const s = StyleSheet.create({
    top: { flexDirection: 'row', alignItems: 'center', gap: S.sm, paddingLeft: S.lg, paddingRight: S.sm, paddingVertical: S.sm, backgroundColor: C.ground },
    logout: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: S.xs, paddingHorizontal: S.sm },
    tabs: {
        flexDirection: 'row', backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line, paddingTop: S.sm, paddingHorizontal: S.xs,
        paddingBottom: Platform.OS === 'android' ? 18 : 24, // clear of the phone's gesture area
    },
    tab: { flex: 1, alignItems: 'center', gap: 2, minHeight: 50 },
    tabOn: { fontFamily: t.strong.fontFamily, color: C.ink },
    tabIcon: { width: 52, height: 32, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
