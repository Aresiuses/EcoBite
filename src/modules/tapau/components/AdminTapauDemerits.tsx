// Admin > Reports: students with active Tapau Buddy demerits, worst first.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { rm, waitDays, when } from '../codes';
import { T, ts } from '../styles';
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

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc('admin_tapau_demerits');
        if (error) console.warn('[tapau] demerit overview failed:', error.message);
        else setRows((data ?? []) as Row[]);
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

    if (!loaded) return null;
    if (rows.length === 0) return <Text style={{ color: T.muted, fontSize: 14, marginBottom: 20 }}>No student has a penalty.</Text>;
    return (
        <View style={{ marginBottom: 16 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: T.text, marginBottom: 8 }}>Tapau Buddy penalties</Text>
            {rows.map((r) => (
                <View key={r.student_id} style={[ts.card, r.suspended && { backgroundColor: '#fef2f2', borderColor: '#fecaca' }]}>
                    <View style={ts.row}>
                        <View style={{ flex: 1 }}>
                            <Text style={ts.memberName}>{r.name ?? r.email ?? 'Student'}{r.desasiswa ? ` · ${r.desasiswa}` : ''}</Text>
                            <Text style={ts.small}>{offences(r.demerits)} · {penalty(r)}</Text>
                            {Number(r.owed) > 0 ? <Text style={ts.small}>Owes a buddy {rm(r.owed)}</Text> : null}
                            {r.reasons.slice(0, 3).map((reason, i) => <Text key={i} style={ts.small}>• {reason}</Text>)}
                        </View>
                        <TouchableOpacity onPress={() => confirmClear(r)} hitSlop={8}>
                            <Text style={{ color: T.purple, fontWeight: '700' }}>Clear</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            ))}
        </View>
    );
}
