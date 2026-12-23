// Vendor Scan tab: one group QR, one list, one confirm.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Switch, Text, TouchableOpacity, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { rm } from '../codes';
import { T, ts } from '../styles';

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
    const [byoc, setByoc] = useState(false);
    const [claiming, setClaiming] = useState(false);

    useEffect(() => {
        setGroup(null);
        setReceipt(null);
        setByoc(false);
        if (!code) return;
        let stale = false;
        supabase.rpc('lookup_tapau_group', { p_code: code }).then(({ data, error }) => {
            if (stale) return;
            if (error) {
                Alert.alert('Group QR not accepted', error.message, [{ text: 'OK', onPress: onClose }], { cancelable: false });
                return;
            }
            setGroup(data as Group);
        });
        return () => { stale = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [code]);

    async function claim() {
        if (!code || !group) return;
        setClaiming(true);
        const { data, error } = await supabase.rpc('claim_tapau_group', { p_code: code, p_expected_count: group.count, p_byoc: byoc });
        setClaiming(false);
        if (error) {
            Alert.alert('Nothing was collected', error.message, [{ text: 'OK', onPress: onClose }], { cancelable: false });
            return;
        }
        setReceipt(data as Receipt);
    }

    return (
        <Modal visible={!!code} transparent animationType="slide" onRequestClose={() => { if (!claiming) onClose(); }}>
            <View style={ts.backdrop}>
                <View style={ts.sheet}>
                    {receipt ? (
                        <>
                            <Text style={[ts.kicker, { color: T.green }]}>✓ GROUP VERIFIED</Text>
                            <Text style={ts.title}>{receipt.count} × {receipt.item_name} handed over</Text>
                            <Text style={ts.body}>{Number(receipt.total) > 0 ? `${rm(receipt.total)} collected · ` : ''}{Number(receipt.co2_kg).toFixed(2)} kg CO₂e prevented · +{receipt.points} eco-points awarded</Text>
                            <TouchableOpacity style={ts.btn} onPress={onClose}><Text style={ts.btnText}>Scan next</Text></TouchableOpacity>
                        </>
                    ) : group ? (
                        <>
                            <Text style={ts.kicker}>TAPAU BUDDY · GROUP PICKUP</Text>
                            <Text style={ts.title}>Give {group.host_name} {group.count} × {group.item_name}</Text>
                            <View style={{ marginTop: 10 }}>
                                {group.meals.map((m, i) => (
                                    <View key={i} style={ts.member}>
                                        <Text style={ts.memberName}>{m.name}{m.is_host ? ' (buddy)' : ''}</Text>
                                        <Text style={{ color: T.muted }}>{Number(m.amount) > 0 ? rm(m.amount) : 'RM0'}</Text>
                                    </View>
                                ))}
                            </View>
                            <Text style={[ts.title, { marginTop: 10 }]}>Collect {rm(group.total)} from {group.host_name}</Text>
                            <View style={[ts.row, { marginTop: 12 }]}>
                                <Text style={[ts.body, { flex: 1, marginTop: 0 }]}>The buddy brought their own container (+5 points for the buddy's meal)</Text>
                                <Switch value={byoc} onValueChange={setByoc} trackColor={{ true: T.green }} />
                            </View>
                            <TouchableOpacity style={ts.btn} onPress={claim} disabled={claiming}>
                                {claiming ? <ActivityIndicator color="#fff" /> : <Text style={ts.btnText}>Complete all {group.count} claims</Text>}
                            </TouchableOpacity>
                            <TouchableOpacity style={ts.ghost} onPress={onClose} disabled={claiming}><Text style={ts.ghostText}>Cancel</Text></TouchableOpacity>
                        </>
                    ) : <ActivityIndicator color={T.purple} style={{ marginVertical: 40 }} />}
                </View>
            </View>
        </Modal>
    );
}
