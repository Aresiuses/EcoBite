// Vendor Scan tab: one group QR, one list, one confirm.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { rm } from '../codes';
import { Button, C, CardLabel, R, Result, S, Sheet, StatRow, SwitchRow, t } from '../../../ui';

interface Props {
    code: string | null; // null = closed
    onClose: () => void;
}

interface Group {
    item_name: string;
    host_name: string;
    meals: { name: string; is_host: boolean; portions: number; amount: number }[];
    count: number;
    total: number;
}

interface Receipt { item_name: string; count: number; total: number; co2_kg: number; points: number }

export default function VendorGroupModal({ code, onClose }: Props) {
    const [group, setGroup] = useState<Group | null>(null);
    const [receipt, setReceipt] = useState<Receipt | null>(null);
    const [failure, setFailure] = useState<{ title: string; message: string } | null>(null);
    const [byoc, setByoc] = useState(false);
    const [claiming, setClaiming] = useState(false);

    useEffect(() => {
        setGroup(null);
        setReceipt(null);
        setFailure(null);
        setByoc(false);
        if (!code) return;
        let stale = false;
        supabase.rpc('lookup_tapau_group', { p_code: code }).then(({ data, error }) => {
            if (stale) return;
            if (error) {
                setFailure({ title: 'Group QR not accepted', message: error.message });
                return;
            }
            setGroup(data as Group);
        });
        return () => { stale = true; };
    }, [code]);

    async function claim() {
        if (!code || !group) return;
        setClaiming(true);
        const { data, error } = await supabase.rpc('claim_tapau_group', { p_code: code, p_expected_count: group.count, p_byoc: byoc });
        setClaiming(false);
        if (error) {
            setFailure({ title: 'Nothing was collected', message: error.message });
            return;
        }
        setReceipt(data as Receipt);
    }

    return (
        <Sheet visible={!!code} onClose={() => { if (!claiming) onClose(); }}>
            {failure ? (
                <>
                    <Result ok={false} title={failure.title}>{failure.message}</Result>
                    <Button style={s.big} label="OK" onPress={onClose} />
                </>
            ) : receipt ? (
                <>
                    <Result ok title="Group verified">{receipt.count} × {receipt.item_name} handed over</Result>
                    <View style={s.stats}>
                        {Number(receipt.total) > 0 ? <StatRow label="Collected" value={rm(receipt.total)} /> : null}
                        <StatRow label="CO₂e prevented" value={`${Number(receipt.co2_kg).toFixed(2)} kg`} />
                        <StatRow label="Eco-points awarded" value={`+${receipt.points}`} last />
                    </View>
                    <Button style={s.big} label="Scan next" onPress={onClose} />
                </>
            ) : group ? (
                <>
                    <CardLabel icon="bag-handle-outline" label="Tapau Buddy group pickup" />
                    <View style={s.panel}>
                        <Text style={t.price} accessibilityRole="header">Give {group.host_name} {group.count} × {group.item_name}</Text>
                        <Text style={[t.display, { marginTop: S.md }]}>Collect {rm(group.total)}</Text>
                        <Text style={t.body}>from {group.host_name}</Text>
                    </View>
                    {group.meals.map((m, i) => (
                        <StatRow
                            key={i} last={i === group.meals.length - 1} value={rm(m.amount)}
                            label={`${m.name}${m.is_host ? ' (buddy)' : ''}${m.portions > 1 ? `, ${m.portions} portions` : ''}`}
                        />
                    ))}
                    <View style={s.byoc}>
                        <SwitchRow
                            label="The buddy brought their own container" hint="+5 points for the buddy's meal"
                            value={byoc} onChange={setByoc}
                        />
                    </View>
                    <Button style={s.big} icon="checkmark" label={`Complete all ${group.count} claims`} onPress={claim} loading={claiming} />
                    <Button kind="outline" label="Cancel" onPress={onClose} disabled={claiming} />
                </>
            ) : (
                <View style={s.checking}>
                    <ActivityIndicator color={C.action} />
                    <Text style={t.body}>Checking the group…</Text>
                </View>
            )}
        </Sheet>
    );
}

const s = StyleSheet.create({
    panel: { backgroundColor: C.ground, borderRadius: R.control, padding: S.lg, marginBottom: S.sm },
    byoc: { borderTopWidth: 1, borderTopColor: C.line, paddingVertical: S.md, marginBottom: S.sm },
    stats: { marginBottom: S.md },
    checking: { alignItems: 'center', gap: S.md, paddingVertical: S.xxl },
    big: { minHeight: 56, marginBottom: S.sm },
});
