// Admin > Reports: students with active Tapau Buddy demerits, worst first.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { penaltyText, rm, waitDays, when } from '../codes';
import { Button, C, LoadFailed, LoadingCards, NothingHere, Section, Table, Tag, TagRow, t } from '../../../ui';
import { TapauStanding } from '../types';

interface Row extends TapauStanding {
    student_id: string;
    name: string | null;
    email: string | null;
    desasiswa: string | null;
    reasons: string[];
    owed: number; // unpaid meals from missed handovers
}

/** 2 demerits = 1 offence; an odd one left over is a warning. */
function offences(demerits: number): string {
    const full = Math.floor(demerits / 2);
    if (demerits === 0) return 'No offences';
    if (full === 0) return '1 warning';
    return `${full} ${full === 1 ? 'offence' : 'offences'}${demerits % 2 ? ' + 1 warning' : ''}`;
}

function penalty(r: Row): string {
    if (r.suspended) return 'Suspended until you clear it';
    if (Number(r.owed) > 0) return `Cannot reserve food until paid back${waitDays(r.demerits) ? `, plus ${waitDays(r.demerits)} days` : ''}`;
    if (r.no_reserve_until) return `Cannot reserve food until ${when(r.no_reserve_until)}`;
    return r.demerits >= 2 ? 'Penalty served' : 'Warning only';
}

export default function AdminTapauDemerits({ refreshing }: { refreshing: boolean }) {
    const [rows, setRows] = useState<Row[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [failed, setFailed] = useState<string | null>(null);

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc('admin_tapau_demerits');
        if (error) console.warn('[tapau] demerit overview failed:', error.message);
        else setRows((data ?? []) as Row[]);
        setFailed(error?.message ?? null);
        setLoaded(true);
    }, []);

    // Reload together with the screen's own pull-to-refresh
    useEffect(() => {
        if (!refreshing) load();
    }, [refreshing, load]);

    function confirmClear(r: Row) {
        Alert.alert('Clear all penalties?', `${r.name ?? r.email ?? 'This student'} can reserve and tapau again straight away. This also cancels anything they owe a buddy. Lost eco-points are not returned.`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Clear',
                onPress: async () => {
                    const { error } = await supabase.rpc('admin_clear_tapau_demerits', { p_student_id: r.student_id });
                    if (error) Alert.alert('Could not clear', error.message);
                    load();
                },
            },
        ]);
    }

    if (!loaded) return <LoadingCards count={1} />;
    return (
        <Section title="Tapau Buddy penalties" count={failed ? undefined : rows.length}>
            {failed ? <LoadFailed what="the penalties" error={failed} /> : rows.length === 0 ? <NothingHere>No student has a penalty.</NothingHere> : (
                <Table
                    columns={[{ label: 'Student', flex: 3 }, { label: 'Penalty now', flex: 4 }, { label: 'Why', flex: 4 }, { label: '', width: 96, end: true }]}
                    rows={rows.map((r) => ({
                        key: r.student_id,
                        cells: [
                            <View>
                                <Text style={t.strong}>{r.name ?? r.email ?? 'Student'}</Text>
                                {r.desasiswa ? <Text style={[t.small, { color: C.inkSoft }]}>{r.desasiswa}</Text> : null}
                            </View>,
                            <View style={{ gap: 4 }}>
                                <TagRow><Tag label={offences(r.demerits)} tone={r.suspended ? 'danger' : r.demerits >= 2 ? 'warning' : 'neutral'} /></TagRow>
                                <Text style={t.body}>{penalty(r)}</Text>
                                {Number(r.owed) > 0 ? <Text style={t.body}>Owes a buddy {rm(r.owed)}</Text> : null}
                            </View>,
                            <View>{r.reasons.slice(0, 3).map((reason, i) => <Text key={i} style={t.body}>{penaltyText(reason)}</Text>)}</View>,
                            <Button kind="outline" label="Clear" onPress={() => confirmClear(r)} />,
                        ],
                    }))}
                />
            )}
        </Section>
    );
}
