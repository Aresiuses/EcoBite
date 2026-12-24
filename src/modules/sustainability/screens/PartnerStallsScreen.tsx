// v1.2 Admin: reward partner stalls. Each desasiswa has one partner stall that holds item
// rewards (containers, straws, merch). Admin sees every vendor grouped by desasiswa, invites
// one per desasiswa, and the vendor accepts or declines in their Stall tab.
// v1.3: a stall belongs to the desasiswa its cafeteria serves unless the admin set one, so choosing a
// desasiswa shows every stall there, who the partner is, and the stalls elsewhere that could be chosen.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { AdminScroll, Button, C, Card, Chip, ChipRow, Columns, LoadingCards, NothingHere, R, S, Section, Sheet, Tag, TagRow, t, useWide } from '../../../ui';
import { DESASISWA_LIST } from '../constants';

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
    const wide = useWide();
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

    if (loading) return <AdminScroll><LoadingCards count={2} /></AdminScroll>;

    /** Choosing a desasiswa here shows its stalls; each one also says who its partner is. */
    const picker = (
        <View style={[styles.picker, wide && styles.pickerWide]} accessibilityRole="tablist">
            {['All', ...DESASISWA_LIST, UNASSIGNED].map((d) => {
                const on = filter === d;
                const p = partners.find((x) => x.desasiswa === d);
                const status = !DESASISWA_LIST.includes(d) ? null
                    : !p ? 'No partner' : p.status === 'accepted' ? stallName(p.vendor_id) : p.status === 'invited' ? 'Waiting…' : 'Declined';
                const color = on ? C.card : p?.status === 'declined' ? C.cili : p?.status === 'invited' ? C.kunyitText : C.inkSoft;
                return (
                    <Pressable
                        key={d} onPress={() => setFilter(d)} accessibilityRole="tab" accessibilityLabel={status ? `${d}: ${status}` : d} accessibilityState={{ selected: on }} aria-selected={on}
                        style={({ pressed }) => [styles.pick, !wide && styles.pickPhone, on && { backgroundColor: C.ink }, pressed && { opacity: 0.75 }]}
                    >
                        <Text style={[t.strong, on && { color: C.card }]}>{d}</Text>
                        {status ? <Text style={[t.small, { color }]} numberOfLines={1}>{status}</Text> : null}
                    </Pressable>
                );
            })}
        </View>
    );

    return (
        <AdminScroll refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }}>
            <Text style={[t.body, styles.intro]}>
                Drink vouchers work at any vendor. Item rewards (containers, straws, merch) are collected at the student's
                desasiswa partner stall. Pick one stall per desasiswa; it becomes active when the vendor accepts.
            </Text>

            <Columns side={picker} sideWidth={240} sideFirst>
                {groups.map((g) => {
                    const partner = g.target ? partners.find((p) => p.desasiswa === g.target) : undefined;
                    return (
                        <Section
                            key={g.key} title={g.title} count={g.rows.length}
                            right={partner && g.key !== 'other' ? <Button kind="quietDanger" label="Remove partner" onPress={() => removePartner(g.target!)} /> : null}
                        >
                            {g.rows.length === 0 ? <NothingHere>{g.key === 'other' ? 'No other stalls.' : 'No stalls here yet.'}</NothingHere> : (
                                <Card style={styles.list}>
                                    {g.rows.map((v, i) => {
                                        const status = partner?.vendor_id === v.vendor_id ? partner.status : null;
                                        const elsewhere = v.partner_for.filter((x) => x.endsWith(':accepted')).map((x) => x.split(':')[0]).filter((d) => d !== g.target);
                                        return (
                                            <View key={v.vendor_id} style={[styles.stall, wide && styles.stallWide, i > 0 && styles.line]}>
                                                <View style={wide && { flex: 1, minWidth: 0 }}>
                                                    <Text style={t.strong}>{v.stall_name}</Text>
                                                    <Text style={[t.small, { color: C.inkSoft }]}>{v.campus_hub ?? 'No cafeteria set'}</Text>
                                                    <TagRow style={{ marginTop: S.xs }}>
                                                        {v.is_suspended ? <Tag tone="danger" icon="ban" label="Suspended" /> : null}
                                                        {g.target ? (
                                                            <Tag
                                                                tone={status === 'accepted' ? 'good' : status === 'invited' ? 'warning' : status === 'declined' ? 'danger' : 'neutral'}
                                                                icon={status === 'accepted' ? 'checkmark' : undefined}
                                                                label={status === 'accepted' ? `Partner of ${g.target}`
                                                                    : status === 'invited' ? 'Invited, waiting for the vendor'
                                                                        : status === 'declined' ? 'Declined the invitation' : elsewhere.length > 0 ? `Not ${g.target}'s partner` : 'Not a partner'}
                                                            />
                                                        ) : null}
                                                    </TagRow>
                                                    {elsewhere.length > 0 && <Text style={[t.small, { marginTop: S.xs }]}>{status === 'accepted' ? 'Also partner of' : 'Partner of'} {elsewhere.join(', ')}</Text>}
                                                </View>
                                                <View style={styles.actions}>
                                                    <Button kind="quiet" label={v.desasiswa ? 'Change desasiswa' : 'Set desasiswa'} onPress={() => setEditing(v)} />
                                                    {status === 'accepted' || status === 'invited' ? null : (
                                                        <Button
                                                            kind="outline" label={status === 'declined' ? 'Invite again' : 'Make partner'} disabled={v.is_suspended}
                                                            // In a desasiswa we already know which one; otherwise ask
                                                            onPress={() => (g.target ? invite(v, g.target) : setInviting(v))}
                                                        />
                                                    )}
                                                </View>
                                            </View>
                                        );
                                    })}
                                </Card>
                            )}
                        </Section>
                    );
                })}
            </Columns>

            {/* Set a vendor's desasiswa */}
            <Sheet visible={!!editing} onClose={() => setEditing(null)}>
                <Text style={[t.title, { marginBottom: S.lg }]} accessibilityRole="header">Desasiswa for {editing?.stall_name}</Text>
                <ChipRow>
                    {DESASISWA_LIST.map((d) => <Chip key={d} label={d} active={editing?.desasiswa === d} onPress={() => editing && setVendorDesasiswa(editing, d)} />)}
                </ChipRow>
                <View style={styles.sheetButtons}>
                    <Button kind="quietDanger" label="Clear" onPress={() => editing && setVendorDesasiswa(editing, null)} />
                    <Button kind="outline" label="Close" onPress={() => setEditing(null)} />
                </View>
            </Sheet>

            {/* Choose which desasiswa this stall should be partner for */}
            <Sheet visible={!!inviting} onClose={() => setInviting(null)}>
                <Text style={[t.title, { marginBottom: S.lg }]} accessibilityRole="header">Make {inviting?.stall_name} the partner stall for…</Text>
                <ChipRow>
                    {DESASISWA_LIST.map((d) => {
                        const p = partners.find((x) => x.desasiswa === d);
                        const mine = p?.vendor_id === inviting?.vendor_id;
                        return (
                            <Chip
                                key={d} label={`${d}${p && !mine ? ' (taken)' : ''}`} active={mine} icon={d === inviting?.desasiswa ? 'home-outline' : undefined}
                                onPress={() => inviting && invite(inviting, d)}
                            />
                        );
                    })}
                </ChipRow>
                <Text style={[t.small, { color: C.inkSoft, marginTop: S.md }]}>A house marks the stall's own desasiswa.</Text>
                <View style={styles.sheetButtons}><Button kind="outline" label="Close" onPress={() => setInviting(null)} /></View>
            </Sheet>
        </AdminScroll>
    );
}

const styles = StyleSheet.create({
    intro: { color: C.inkSoft, maxWidth: 720, marginBottom: S.xl },
    picker: { flexDirection: 'row', flexWrap: 'wrap', gap: S.sm, marginBottom: S.md },
    pickerWide: { flexDirection: 'column', flexWrap: 'nowrap', backgroundColor: C.card, borderRadius: R.card, padding: S.sm, gap: S.xs },
    pick: { minHeight: 48, justifyContent: 'center', borderRadius: R.control, backgroundColor: C.card, paddingHorizontal: S.md, paddingVertical: S.xs },
    pickPhone: { width: '48.5%' },
    list: { paddingVertical: S.xs, marginBottom: 0 },
    stall: { paddingVertical: S.md, gap: S.sm },
    stallWide: { flexDirection: 'row', alignItems: 'center', gap: S.lg },
    line: { borderTopWidth: 1, borderTopColor: C.line },
    actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: S.lg },
    sheetButtons: { gap: S.sm, marginTop: S.xl },
});
