// The frame of every vendor screen: one scrolling column, with an optional button that stays in reach at the bottom.
import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { C, LoadingCards, S, page, t } from '../../../ui';

interface Props {
    title?: string;
    sub?: string;
    top?: React.ReactNode;    // above the title, for a notice that has to be read first
    footer?: React.ReactNode; // stays in place while the page scrolls
    refreshing?: boolean;
    onRefresh?: () => void;
    children: React.ReactNode;
}

export default function VendorPage({ title, sub, top, footer, refreshing = false, onRefresh, children }: Props) {
    return (
        <View style={s.fill}>
            <ScrollView
                style={s.fill} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
                refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.action]} tintColor={C.action} /> : undefined}
            >
                {top}
                {title ? (
                    <View style={s.head}>
                        <Text style={t.title} accessibilityRole="header">{title}</Text>
                        {sub ? <Text style={[t.body, { color: C.inkSoft }]}>{sub}</Text> : null}
                    </View>
                ) : null}
                {children}
            </ScrollView>
            {footer ? <View style={s.footer}><View style={s.footerIn}>{footer}</View></View> : null}
        </View>
    );
}

export function VendorLoading() {
    return <View style={s.content}><LoadingCards /></View>;
}

const s = StyleSheet.create({
    fill: { flex: 1 },
    content: { ...page, padding: S.lg, paddingBottom: S.xxl },
    head: { marginBottom: S.md },
    footer: { backgroundColor: C.ground, borderTopWidth: 1, borderTopColor: C.line },
    footerIn: { ...page, paddingHorizontal: S.lg, paddingVertical: S.sm },
});
