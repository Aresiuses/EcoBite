// Layout pieces for the Admin Panel (DESIGN.md, sections 8 and 9): the page, a case with its decision, and tables.
import React from 'react';
import { RefreshControl, ScrollView, StyleProp, StyleSheet, Text, View, ViewStyle, useWindowDimensions } from 'react-native';
import { Notice } from './Bits';
import Card from './Card';
import { C, R, S, WIDE, t } from './theme';

const TABLE = 1000; // px: from here up, next to the side menu, there is room for aligned columns

export function useWide(): boolean {
    return useWindowDimensions().width >= WIDE;
}

/** One scrolling admin page. */
export function AdminScroll({ children, refreshing = false, onRefresh }: { children: React.ReactNode; refreshing?: boolean; onRefresh?: () => void }) {
    const wide = useWide();
    return (
        <ScrollView
            contentContainerStyle={[s.page, wide && s.pageWide]} keyboardShouldPersistTaps="handled"
            refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.action]} tintColor={C.action} /> : undefined}
        >
            {children}
        </ScrollView>
    );
}

/** The main content with a narrower column beside it. One column on a phone, in the order main then side unless sideFirst. */
export function Columns({ children, side, sideWidth = 340, sideFirst }: { children: React.ReactNode; side: React.ReactNode; sideWidth?: number; sideFirst?: boolean }) {
    const room = useWindowDimensions().width >= TABLE;
    const a = <View key="main" style={room && { flex: 1, minWidth: 0 }}>{children}</View>;
    const b = <View key="side" style={room && { width: sideWidth }}>{side}</View>;
    return <View style={room ? s.columns : { gap: S.md }}>{sideFirst ? [b, a] : [a, b]}</View>;
}

export function Section({ title, count, right, children, style }: { title: string; count?: number; right?: React.ReactNode; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
    return (
        <View style={[{ marginBottom: S.xl }, style]}>
            <View style={s.sectionHead}>
                <Text style={[t.title, { flex: 1 }]} accessibilityRole="header">{title}{count === undefined ? '' : ` (${count})`}</Text>
                {right}
            </View>
            {children}
        </View>
    );
}

/** A white line that says a list is empty, so it can't be mistaken for a page that failed to load. */
export function NothingHere({ children }: { children: string }) {
    return <Card style={{ marginBottom: 0 }}><Text style={t.body}>{children}</Text></Card>;
}

/** Shown instead of "nothing is waiting" when we could not ask the database. */
export function LoadFailed({ what, error }: { what: string; error: string }) {
    return <Notice icon="cloud-offline-outline" tone="danger" live title={`Could not load ${what}`} text={`${error}\nPress Refresh to try again.`} />;
}

/** One case: who and what on the left, the decision on the right. On a phone the decision comes below the evidence. */
export function CaseCard({ title, tags, children, decision, tight }: {
    title: string; tags?: React.ReactNode; children: React.ReactNode; decision: React.ReactNode;
    tight?: boolean; // inside a column that is already narrow
}) {
    const width = useWindowDimensions().width;
    const wide = width >= WIDE;
    return (
        <Card style={wide && s.case}>
            <View style={wide && { flex: 1, minWidth: 0 }}>
                <View style={s.caseHead}>
                    <Text style={[t.title, { flexShrink: 1 }]}>{title}</Text>
                    {tags}
                </View>
                {children}
            </View>
            <View style={[s.decision, wide ? [s.decisionWide, { width: width >= TABLE && !tight ? 320 : 232 }] : s.decisionBelow]}>{decision}</View>
        </Card>
    );
}

/** "Meeting point   Main lobby" */
export function Fact({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <View style={s.fact}>
            <Text style={[t.body, s.factLabel]}>{label}</Text>
            <Text style={[t.body, { flex: 1 }]}>{children}</Text>
        </View>
    );
}

/** Words that a student or a vendor wrote, kept apart from what the app knows. */
export function Quote({ from, children }: { from: string; children: React.ReactNode }) {
    return (
        <View style={s.quote}>
            <Text style={[t.small, { color: C.inkSoft }]}>{from}</Text>
            <Text style={t.body}>{children}</Text>
        </View>
    );
}

export interface Column { label: string; flex?: number; width?: number; end?: boolean; showLabel?: boolean }

/**
 * A list with aligned columns. Where there is no room, every row becomes a small card, and columns
 * with showLabel keep their name next to the value.
 */
export function Table({ columns, rows }: { columns: Column[]; rows: { key: string; cells: React.ReactNode[] }[] }) {
    const room = useWindowDimensions().width >= TABLE;
    const size = (c: Column): ViewStyle => ({ ...(c.width ? { width: c.width } : { flex: c.flex ?? 1, minWidth: 0 }), alignItems: c.end ? 'flex-end' : 'stretch' });
    if (!room) {
        return (
            <View>
                {rows.map((r) => (
                    <Card key={r.key} style={{ gap: S.sm }}>
                        {r.cells.map((cell, i) => (cell === null ? null : columns[i].showLabel ? (
                            <View key={i} style={s.cellLine}>
                                <Text style={[t.body, s.factLabel]}>{columns[i].label}</Text>
                                <View style={{ flex: 1 }}>{cell}</View>
                            </View>
                        ) : <View key={i}>{cell}</View>))}
                    </Card>
                ))}
            </View>
        );
    }
    return (
        <Card style={{ paddingVertical: S.xs, marginBottom: 0 }}>
            <View style={s.row}>
                {columns.map((c, i) => <View key={i} style={size(c)}><Text style={[t.small, { color: C.inkSoft }]}>{c.label}</Text></View>)}
            </View>
            {rows.map((r) => (
                <View key={r.key} style={[s.row, s.rowLine]}>
                    {columns.map((c, i) => <View key={i} style={size(c)}>{r.cells[i]}</View>)}
                </View>
            ))}
        </Card>
    );
}

const s = StyleSheet.create({
    page: { width: '100%', maxWidth: 1200, padding: S.lg, paddingBottom: S.xxl * 2 },
    pageWide: { paddingHorizontal: 28, paddingTop: S.xl },
    columns: { flexDirection: 'row', alignItems: 'flex-start', gap: S.xl },
    sectionHead: { flexDirection: 'row', alignItems: 'center', gap: S.md, marginBottom: S.md },
    case: { flexDirection: 'row', gap: S.xl, padding: S.xl },
    caseHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: S.sm, marginBottom: S.sm },
    decision: { gap: S.sm },
    decisionWide: { borderLeftWidth: 1, borderLeftColor: C.line, paddingLeft: S.xl },
    decisionBelow: { borderTopWidth: 1, borderTopColor: C.line, marginTop: S.lg, paddingTop: S.lg },
    fact: { flexDirection: 'row', gap: S.md, marginTop: S.xs },
    factLabel: { width: 120, color: C.inkSoft },
    quote: { backgroundColor: C.ground, borderRadius: R.control, padding: S.md, marginTop: S.md, gap: 2 },
    cellLine: { flexDirection: 'row', alignItems: 'center', gap: S.md },
    row: { flexDirection: 'row', alignItems: 'center', gap: S.lg, paddingVertical: S.md },
    rowLine: { borderTopWidth: 1, borderTopColor: C.line },
});
