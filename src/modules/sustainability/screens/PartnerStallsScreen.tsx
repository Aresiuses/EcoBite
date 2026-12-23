// v1.2 Admin: reward partner stalls. Each desasiswa has one partner stall that holds item
// rewards (containers, straws, merch). Admin sees every vendor grouped by desasiswa, invites
// one per desasiswa, and the vendor accepts or declines in their Stall tab.
// v1.3: a stall belongs to the desasiswa its cafeteria serves unless the admin set one, so choosing a
// desasiswa shows every stall there, who the partner is, and the stalls elsewhere that could be chosen.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, RefreshControl, Modal, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { COLORS, DESASISWA_LIST } from '../constants';

interface VendorRow {
    vendor_id: string;
    stall_name: string;
    campus_hub: string | null;
    desasiswa: string | null;
    is_suspended: boolean;
    partner_for: string[]; // e.g. ["Restu:accepted"]
}

interface PartnerRow {
    desasiswa: string;
    vendor_id: string;
    status: 'invited' | 'accepted' | 'declined';
}

const UNASSIGNED = 'Not set';

/** Which desasiswa each cafeteria serves (names from VendorProfileScreen's USM_CAFETERIA_HUBS). */
const HUB_DESASISWA: Record<string, string[]> = {
    'Cafeteria Restu Saujana': ['Restu', 'Saujana'],
    'Cafeteria Bakti Permai': ['Bakti Permai'],
    'Cafeteria Indah Kembara': ['Indah Kembara'],
    'Cafeteria Tekun': ['Tekun'],
    'Cafeteria Aman Damai': ['Aman Damai'],
};

function locatedIn(v: VendorRow): string[] {
    if (v.desasiswa) return [v.desasiswa]; // the admin's or vendor's own choice wins
    return HUB_DESASISWA[v.campus_hub ?? ''] ?? [];
}

export default function PartnerStallsScreen() {
    const [vendors, setVendors] = useState<VendorRow[]>([]);
    const [partners, setPartners] = useState<PartnerRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [filter, setFilter] = useState<string>('All');
    const [editing, setEditing] = useState<VendorRow | null>(null); // set desasiswa
    const [inviting, setInviting] = useState<VendorRow | null>(null); // choose desasiswa to partner

    const load = useCallback(async () => {
        const [v, p] = await Promise.all([
            supabase.rpc('admin_list_vendors'),
            supabase.from('desasiswa_partners').select('desasiswa, vendor_id, status'),
        ]);
        if (v.error) Alert.alert('Could not load stalls', v.error.message);
        if (p.error) console.warn('[sustainability] partners failed:', p.error.message);
        setVendors((v.data ?? []) as VendorRow[]);
        setPartners((p.data ?? []) as PartnerRow[]);
        setLoading(false);
        setRefreshing(false);
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const groups = useMemo(() => {
        const partnerOf = (d: string) => partners.find((p) => p.desasiswa === d);
        // The partner stall first, then by name
        const sorted = (rows: VendorRow[], d: string) => [...rows].sort((a, b) => {
            const first = partnerOf(d)?.vendor_id;
            return Number(b.vendor_id === first) - Number(a.vendor_id === first) || a.stall_name.localeCompare(b.stall_name);
        });
        // A partner can come from another desasiswa: list it here too, or it would seem to be missing
        const here = (d: string) => sorted(vendors.filter((v) => locatedIn(v).includes(d) || partnerOf(d)?.vendor_id === v.vendor_id), d);

        if (filter === UNASSIGNED) {
            return [{ key: UNASSIGNED, title: 'No desasiswa', rows: vendors.filter((v) => locatedIn(v).length === 0), target: null }];
        }
        if (filter !== 'All') {
            const rows = here(filter);
            return [
                { key: filter, title: `Stalls in ${filter}`, rows, target: filter },
                { key: 'other', title: 'Other stalls you can choose', rows: sorted(vendors.filter((v) => !rows.includes(v)), filter), target: filter },
            ];
        }
        return [
            ...DESASISWA_LIST.map((d) => ({ key: d, title: `Desasiswa ${d}`, rows: here(d), target: d as string | null })),
            { key: UNASSIGNED, title: 'No desasiswa', rows: vendors.filter((v) => locatedIn(v).length === 0), target: null },
        ].filter((g) => g.key !== UNASSIGNED || g.rows.length > 0);
    }, [vendors, partners, filter]);

    const stallName = (id: string) => vendors.find((v) => v.vendor_id === id)?.stall_name ?? 'Stall';

    async function setVendorDesasiswa(v: VendorRow, d: string | null) {
        const { error } = await supabase.rpc('admin_set_vendor_desasiswa', { p_vendor_id: v.vendor_id, p_desasiswa: d });
        if (error) return Alert.alert('Could not update', error.message);
        setEditing(null);
        load();
    }

    function invite(v: VendorRow, d: string) {
        const current = partners.find((p) => p.desasiswa === d);
        const replaceNote = current && current.vendor_id !== v.vendor_id
            ? `\n\nThis replaces ${stallName(current.vendor_id)} (${current.status}).`
            : '';
        Alert.alert(
            `Partner stall for ${d}?`,
            `Invite ${v.stall_name} to hold reward items for Desasiswa ${d}. It becomes active once the vendor accepts in their Stall tab.${replaceNote}`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Send invite', onPress: async () => {
                        const { error } = await supabase.rpc('admin_invite_partner', { p_desasiswa: d, p_vendor_id: v.vendor_id });
                        if (error) return Alert.alert('Could not invite', error.message);
                        setInviting(null);
                        load();
                    },
                },
            ]
        );
    }

    function removePartner(d: string) {
        Alert.alert(`Remove ${d}'s partner stall?`, 'Students from this desasiswa won\'t be able to redeem item rewards until a new partner accepts.', [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Remove', style: 'destructive', onPress: async () => {
                    const { error } = await supabase.rpc('admin_remove_partner', { p_desasiswa: d });
                    if (error) return Alert.alert('Could not remove', error.message);
                    load();
                },
            },
        ]);
    }

    if (loading) return <ActivityIndicator style={{ marginTop: 40 }} color={COLORS.green} />;

    return (
        <ScrollView
            style={styles.container}
            contentContainerStyle={styles.content}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
        >
            <Text style={styles.intro}>
                Drink vouchers work at any vendor. Item rewards (containers, straws, merch) are collected at the student's
                desasiswa partner stall. Pick one stall per desasiswa; it becomes active when the vendor accepts.
            </Text>

            {/* Overview */}
            <View style={styles.overview}>
                {DESASISWA_LIST.map((d) => {
                    const p = partners.find((x) => x.desasiswa === d);
                    const tone = !p ? styles.ovNone : p.status === 'accepted' ? styles.ovOk : p.status === 'invited' ? styles.ovWait : styles.ovNo;
                    return (
                        <TouchableOpacity key={d} style={[styles.ovItem, tone, filter === d && { borderColor: COLORS.green, borderWidth: 2 }]} onPress={() => setFilter(d)}>
                            <Text style={styles.ovName}>{d}</Text>
                            <Text style={styles.ovStatus} numberOfLines={1}>
                                {!p ? 'No partner' : p.status === 'accepted' ? stallName(p.vendor_id) : p.status === 'invited' ? 'Waiting…' : 'Declined'}
                            </Text>
                        </TouchableOpacity>
                    );
                })}
            </View>

            {/* Sort / filter by desasiswa */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 10 }}>
                {['All', ...DESASISWA_LIST, UNASSIGNED].map((d) => (
                    <TouchableOpacity key={d} style={[styles.chip, filter === d && styles.chipOn]} onPress={() => setFilter(d)}>
                        <Text style={[styles.chipText, filter === d && styles.chipTextOn]}>{d}</Text>
                    </TouchableOpacity>
                ))}
            </ScrollView>

            {groups.map((g) => {
                const partner = g.target ? partners.find((p) => p.desasiswa === g.target) : undefined;
                return (
                    <View key={g.key} style={{ marginBottom: 18 }}>
                        <View style={styles.groupHead}>
                            <Text style={styles.groupTitle}>{g.title} ({g.rows.length})</Text>
                            {partner && g.key !== 'other' && (
                                <TouchableOpacity onPress={() => removePartner(g.target!)}>
                                    <Text style={styles.removeText}>Remove partner</Text>
                                </TouchableOpacity>
                            )}
                        </View>
                        {g.rows.length === 0 && (
                            <Text style={styles.empty}>{g.key === 'other' ? 'No other stalls.' : 'No stalls here yet.'}</Text>
                        )}
                        {g.rows.map((v) => {
                            const status = partner?.vendor_id === v.vendor_id ? partner.status : null;
                            const elsewhere = v.partner_for.filter((x) => x.endsWith(':accepted')).map((x) => x.split(':')[0]).filter((d) => d !== g.target);
                            return (
                                <View key={v.vendor_id} style={[styles.card, status === 'accepted' && styles.cardPartner]}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={styles.stall}>{v.stall_name}{v.is_suspended ? '  ⛔ suspended' : ''}</Text>
                                        <Text style={styles.meta}>{v.campus_hub ?? 'No cafeteria set'}</Text>
                                        {g.target ? (
                                            <Text style={[styles.badge, status === 'accepted' ? styles.badgeOk : status === 'invited' ? styles.badgeWait : status === 'declined' ? styles.badgeNo : styles.badgeNone]}>
                                                {status === 'accepted' ? `✓ Partner of ${g.target}`
                                                    : status === 'invited' ? 'Invited, waiting for the vendor'
                                                        : status === 'declined' ? 'Declined the invitation' : elsewhere.length > 0 ? `Not ${g.target}'s partner` : 'Not a partner'}
                                            </Text>
                                        ) : null}
                                        {elsewhere.length > 0 && <Text style={styles.partnerFor}>{status === 'accepted' ? 'Also partner of' : 'Partner of'} {elsewhere.join(', ')}</Text>}
                                    </View>
                                    <View style={{ gap: 6, alignItems: 'flex-end' }}>
                                        {status === 'accepted' || status === 'invited' ? null : (
                                            <TouchableOpacity
                                                style={[styles.smallBtn, v.is_suspended && { opacity: 0.4 }]}
                                                // In a desasiswa we already know which one; otherwise ask
                                                onPress={() => (g.target ? invite(v, g.target) : setInviting(v))}
                                                disabled={v.is_suspended}
                                            >
                                                <Ionicons name="star-outline" size={14} color="#fff" />
                                                <Text style={styles.smallBtnText}>{status === 'declined' ? 'Invite again' : 'Make partner'}</Text>
                                            </TouchableOpacity>
                                        )}
                                        <TouchableOpacity onPress={() => setEditing(v)}>
                                            <Text style={styles.linkText}>{v.desasiswa ? 'Change desasiswa' : 'Set desasiswa'}</Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>
                            );
                        })}
                    </View>
                );
            })}

            {/* Set a vendor's desasiswa */}
            <Modal visible={!!editing} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
                <View style={styles.backdrop}>
                    <View style={styles.modal}>
                        <Text style={styles.modalTitle}>Desasiswa for {editing?.stall_name}</Text>
                        <View style={styles.wrap}>
                            {DESASISWA_LIST.map((d) => (
                                <TouchableOpacity key={d} style={[styles.chip, editing?.desasiswa === d && styles.chipOn]} onPress={() => editing && setVendorDesasiswa(editing, d)}>
                                    <Text style={[styles.chipText, editing?.desasiswa === d && styles.chipTextOn]}>{d}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                        <TouchableOpacity onPress={() => editing && setVendorDesasiswa(editing, null)}>
                            <Text style={styles.removeText}>Clear</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.closeBtn} onPress={() => setEditing(null)}>
                            <Text style={styles.closeText}>Close</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* Choose which desasiswa this stall should be partner for */}
            <Modal visible={!!inviting} transparent animationType="fade" onRequestClose={() => setInviting(null)}>
                <View style={styles.backdrop}>
                    <View style={styles.modal}>
                        <Text style={styles.modalTitle}>Make {inviting?.stall_name} the partner stall for…</Text>
                        <View style={styles.wrap}>
                            {DESASISWA_LIST.map((d) => {
                                const p = partners.find((x) => x.desasiswa === d);
                                const mine = p?.vendor_id === inviting?.vendor_id;
                                return (
                                    <TouchableOpacity key={d} style={[styles.chip, d === inviting?.desasiswa && styles.chipSuggest, mine && styles.chipOn]} onPress={() => inviting && invite(inviting, d)}>
                                        <Text style={[styles.chipText, mine && styles.chipTextOn]}>
                                            {d}{p && !mine ? ' (taken)' : ''}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                        <Text style={styles.meta}>Highlighted = the stall's own desasiswa.</Text>
                        <TouchableOpacity style={styles.closeBtn} onPress={() => setInviting(null)}>
                            <Text style={styles.closeText}>Close</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bg },
    content: { padding: 16, paddingBottom: 40 },
    intro: { fontSize: 12, color: COLORS.muted, lineHeight: 17, marginBottom: 10 },
    overview: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    ovItem: { width: '48.5%', borderRadius: 10, padding: 8, borderWidth: 1 },
    ovOk: { backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' },
    ovWait: { backgroundColor: '#fffbeb', borderColor: '#fde68a' },
    ovNo: { backgroundColor: '#fef2f2', borderColor: '#fecaca' },
    ovNone: { backgroundColor: COLORS.card, borderColor: COLORS.border },
    ovName: { fontSize: 12, fontWeight: '800', color: COLORS.text },
    ovStatus: { fontSize: 11, color: COLORS.muted, marginTop: 1 },
    chip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#e2e8f0', marginRight: 6, marginBottom: 6 },
    chipOn: { backgroundColor: COLORS.green },
    chipSuggest: { borderWidth: 2, borderColor: COLORS.green },
    chipText: { fontSize: 12, color: '#334155', fontWeight: '600' },
    chipTextOn: { color: '#fff', fontWeight: '800' },
    groupHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
    groupTitle: { fontSize: 14, fontWeight: '800', color: '#334155' },
    removeText: { color: COLORS.red, fontWeight: '700', fontSize: 12, marginTop: 6 },
    empty: { fontSize: 12, color: COLORS.muted, marginBottom: 6 },
    card: {
        flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: COLORS.card, borderRadius: 12,
        borderWidth: 1, borderColor: COLORS.border, padding: 12, marginBottom: 8,
    },
    cardPartner: { borderColor: COLORS.green, borderWidth: 2 },
    stall: { fontSize: 14, fontWeight: '800', color: COLORS.text },
    meta: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
    badge: { alignSelf: 'flex-start', fontSize: 12, fontWeight: '700', borderRadius: 6, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 3, marginTop: 6 },
    badgeOk: { backgroundColor: COLORS.greenLight, color: COLORS.greenDark },
    badgeWait: { backgroundColor: '#fef3c7', color: '#92400e' },
    badgeNo: { backgroundColor: '#fee2e2', color: '#b91c1c' },
    badgeNone: { backgroundColor: '#f1f5f9', color: COLORS.muted },
    partnerFor: { fontSize: 11, color: COLORS.greenDark, fontWeight: '700', marginTop: 4 },
    smallBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.green, borderRadius: 8, paddingVertical: 7, paddingHorizontal: 10 },
    smallBtnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
    linkText: { color: COLORS.green, fontWeight: '700', fontSize: 12 },
    backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'center', padding: 20 },
    modal: { backgroundColor: '#fff', borderRadius: 14, padding: 18 },
    modalTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text, marginBottom: 10 },
    wrap: { flexDirection: 'row', flexWrap: 'wrap' },
    closeBtn: { marginTop: 14, backgroundColor: '#f1f5f9', borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
    closeText: { color: '#334155', fontWeight: '700' },
});
