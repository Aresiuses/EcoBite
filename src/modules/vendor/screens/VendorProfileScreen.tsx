import React, { useState, useEffect } from 'react';
import { rm } from '../../../lib/money';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { Vendor, MenuPreset } from '../../../types/database';
import { AllergenPicker, CategoryPicker, Label } from '../components/FoodPickers';
import VendorPage, { VendorLoading } from '../components/VendorPage';
import { categoriesOf, toggleInList } from '../foodOptions';
import VendorRatings from '../../ratings/VendorRatings';
import { DESASISWA_LIST } from '../../sustainability/constants';
import {
    Button, C, Card, CardLabel, Chip, ChipRow, Field, Notice, R, S, SegmentsHeader, Sheet, SwitchRow, Tag, TagRow, t,
} from '../../../ui';

type StallView = 'profile' | 'presets' | 'ratings';

// v1.2: invitations to be a desasiswa's reward partner stall (holds containers, straws, merch)
interface PartnerInvite {
    desasiswa: string;
    status: 'invited' | 'accepted' | 'declined';
    invited_at: string;
}

const USM_CAFETERIA_HUBS = [
    'Cafeteria Restu Saujana',
    'Cafeteria Bakti Permai',
    'Cafeteria Indah Kembara',
    'Cafeteria Tekun',
    'Cafeteria Aman Damai',
    'Event / Faculty Venue',
];

// Generate 30-minute time slots from 06:00 AM to 11:30 PM
const TIME_SLOTS = Array.from({ length: 36 }, (_, i) => {
    const totalMinutes = (6 * 60) + (i * 30);
    const hours24 = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60 === 0 ? '00' : '30';
    const period = hours24 >= 12 ? 'PM' : 'AM';
    const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
    return `${hours12.toString().padStart(2, '0')}:${minutes} ${period}`;
});

export default function VendorProfileScreen() {
    const [loading, setLoading] = useState(true);
    const [view, setView] = useState<StallView>('profile');
    const [saving, setSaving] = useState(false);
    const [vendor, setVendor] = useState<Vendor | null>(null);

    // Stall Form State
    const [stallName, setStallName] = useState('');
    const [campusHub, setCampusHub] = useState(USM_CAFETERIA_HUBS[0]);
    const [openTime, setOpenTime] = useState('08:00 AM');
    const [closeTime, setCloseTime] = useState('08:00 PM');
    const [activeTimePicker, setActiveTimePicker] = useState<'open' | 'close' | null>(null);
    const [halalCertified, setHalalCertified] = useState(true);
    const [desasiswa, setDesasiswa] = useState<string | null>(null); // v1.2: nearest desasiswa
    const [invites, setInvites] = useState<PartnerInvite[]>([]);

    // Quick Menu Preset Form State
    const [presets, setPresets] = useState<MenuPreset[]>([]);
    const [presetName, setPresetName] = useState('');
    const [presetCategories, setPresetCategories] = useState<string[]>(['rice']); // v1.1 multi-select, first = main
    const [presetAllergens, setPresetAllergens] = useState<string[]>([]);
    const [presetWeight, setPresetWeight] = useState('0.35');
    const [presetPrice, setPresetPrice] = useState('2.00');

    useEffect(() => {
        fetchVendorData();
    }, []);

    async function fetchVendorData() {
        setLoading(true);
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
            setLoading(false);
            return;
        }

        const { data: vendorData } = await supabase
            .from('vendors')
            .select('*')
            .eq('owner_id', user.id)
            .single();

        if (vendorData) {
            setVendor(vendorData);
            setStallName(vendorData.stall_name);
            setCampusHub(vendorData.campus_hub);
            setHalalCertified(vendorData.halal_certified);
            setDesasiswa(vendorData.desasiswa ?? null);

            const { data: inv, error: invErr } = await supabase.rpc('my_partner_invitations');
            if (invErr) console.warn('[vendor] partner invitations failed:', invErr.message);
            else setInvites((inv ?? []) as PartnerInvite[]);

            // Parse existing "08:00 AM - 08:00 PM" string back into dropdown values
            if (vendorData.operating_hours && vendorData.operating_hours.includes(' - ')) {
                const [savedOpen, savedClose] = vendorData.operating_hours.split(' - ');
                if (TIME_SLOTS.includes(savedOpen)) setOpenTime(savedOpen);
                if (TIME_SLOTS.includes(savedClose)) setCloseTime(savedClose);
            }

            const { data: presetData } = await supabase
                .from('menu_presets')
                .select('*')
                .eq('vendor_id', vendorData.id);
            if (presetData) setPresets(presetData);
        }
        setLoading(false);
    }

    async function handleSaveProfile() {
        if (!stallName.trim()) {
            Alert.alert('Validation Error', 'Please enter your stall or organization name.');
            return;
        }

        if (TIME_SLOTS.indexOf(closeTime) <= TIME_SLOTS.indexOf(openTime)) {
            Alert.alert('Invalid Hours', 'Closing time must be later than opening time.');
            return;
        }

        setSaving(true);
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
            Alert.alert('Auth Error', 'You must be logged in as a vendor.');
            setSaving(false);
            return;
        }

        const payload = {
            owner_id: user.id,
            stall_name: stallName.trim(),
            campus_hub: campusHub,
            operating_hours: `${openTime} - ${closeTime}`,
            halal_certified: halalCertified,
            desasiswa,
        };

        const { data, error } = vendor
            ? await supabase.from('vendors').update(payload).eq('id', vendor.id).select().single()
            : await supabase.from('vendors').insert(payload).select().single();

        setSaving(false);
        if (error) {
            Alert.alert('Error', error.message);
        } else {
            setVendor(data);
            Alert.alert('Success', 'Stall profile saved.');
        }
    }

    async function respondInvite(inv: PartnerInvite, accept: boolean) {
        const { error } = await supabase.rpc('vendor_respond_partner', { p_desasiswa: inv.desasiswa, p_accept: accept });
        if (error) {
            Alert.alert('Could not respond', error.message);
            return;
        }
        setInvites((prev) => prev.map((i) => (i.desasiswa === inv.desasiswa ? { ...i, status: accept ? 'accepted' : 'declined' } : i)));
        if (accept) {
            Alert.alert(
                'You are now a partner stall',
                `Students from Desasiswa ${inv.desasiswa} will collect reward items (containers, straws, merch) at your stall. Scan their voucher QR in the Scan tab and hand over the item.`
            );
        }
    }

    async function handleAddPreset() {
        if (!vendor) {
            Alert.alert('Save Profile First', 'Please save your stall profile before adding menu presets.');
            return;
        }
        if (!presetName.trim()) {
            Alert.alert('Missing Dish Name', 'Enter a dish name for the preset.');
            return;
        }
        if (presetCategories.length === 0) {
            Alert.alert('Pick a Food Category', 'Choose at least one food category.');
            return;
        }

        const { data, error } = await supabase
            .from('menu_presets')
            .insert({
                vendor_id: vendor.id,
                item_name: presetName.trim(),
                food_category: presetCategories[0],
                food_categories: presetCategories,
                default_weight_kg: parseFloat(presetWeight) || 0.3,
                default_price: parseFloat(presetPrice) || 0,
                allergens: presetAllergens,
                dietary_tags: halalCertified ? ['Halal'] : [],
            })
            .select()
            .single();

        if (error) {
            Alert.alert('Error', error.message);
        } else if (data) {
            setPresets([...presets, data]);
            setPresetName('');
            setPresetCategories(['rice']);
            setPresetAllergens([]);
        }
    }

    if (loading) return <VendorLoading />;

    return (
        <View style={{ flex: 1 }}>
            <SegmentsHeader<StallView>
                items={[{ key: 'profile', label: 'Profile' }, { key: 'presets', label: `Presets (${presets.length})` }, { key: 'ratings', label: 'Ratings' }]}
                value={view} onChange={setView}
            />
            {view === 'ratings' ? <VendorRatings /> : view === 'profile' ? (
                // A key for each view, so the second one starts at its top
                <VendorPage key="profile" title="Stall Profile & Setup" top={invites.map((inv) => <Invite key={inv.desasiswa} invite={inv} onRespond={respondInvite} />)}>
                    <Card style={s.group}>
                        <Field
                            label="Stall / event organizer name" placeholder="e.g., Gerai Nasi Campur Kak Ani"
                            value={stallName} onChangeText={setStallName}
                        />
                        <View>
                            <Text style={[t.strong, s.label]}>Operating hours</Text>
                            <View style={s.pair}>
                                <TimeButton label="Opens at" value={openTime} onPress={() => setActiveTimePicker('open')} />
                                <TimeButton label="Closes at" value={closeTime} onPress={() => setActiveTimePicker('close')} />
                            </View>
                        </View>
                        <SwitchRow label="Halal certified stall" value={halalCertified} onChange={setHalalCertified} />
                    </Card>

                    <Card style={s.group}>
                        <View>
                            <Label>Campus dining hub</Label>
                            <ChipRow>
                                {USM_CAFETERIA_HUBS.map((hub) => <Chip key={hub} label={hub} active={campusHub === hub} onPress={() => setCampusHub(hub)} />)}
                            </ChipRow>
                        </View>
                        <View>
                            <Label hint="Used to pick reward partner stalls for each desasiswa.">Nearest desasiswa</Label>
                            <ChipRow>
                                {DESASISWA_LIST.map((d) => <Chip key={d} label={d} active={desasiswa === d} onPress={() => setDesasiswa(desasiswa === d ? null : d)} />)}
                            </ChipRow>
                        </View>
                    </Card>
                    <Button label="Save Stall Profile" onPress={handleSaveProfile} loading={saving} />
                </VendorPage>
            ) : (
                <VendorPage key="presets" title="Quick Drop Menu Presets" sub="Save frequent dishes to list surplus in 2 taps at closing time.">
                    <Card style={s.group}>
                        <Field label="Dish name" placeholder="e.g., Ayam Masak Merah + Rice" value={presetName} onChangeText={setPresetName} />
                        <View style={s.pair}>
                            <View style={s.half}><Field label="Est. weight (kg)" keyboardType="decimal-pad" value={presetWeight} onChangeText={setPresetWeight} /></View>
                            <View style={s.half}><Field label="Surplus price (RM)" keyboardType="decimal-pad" value={presetPrice} onChangeText={setPresetPrice} /></View>
                        </View>
                        <CategoryPicker picked={presetCategories} onToggle={(cat) => setPresetCategories((prev) => toggleInList(prev, cat))} />
                        <AllergenPicker picked={presetAllergens} onToggle={(a) => setPresetAllergens((prev) => toggleInList(prev, a))} />
                        <Button icon="add" label="Add Menu Preset" onPress={handleAddPreset} />
                    </Card>

                    {presets.length > 0 ? (
                        <Card style={{ paddingVertical: S.xs }}>
                            {presets.map((item, i) => (
                                <View key={item.id} style={[s.preset, i > 0 && s.line]}>
                                    <View style={s.presetHead}>
                                        <Text style={[t.button, { flex: 1 }]}>{item.item_name}</Text>
                                        <Text style={t.button}>{rm(item.default_price)}</Text>
                                    </View>
                                    <Text style={[t.small, { color: C.inkSoft }]}>{item.default_weight_kg} kg, {categoriesOf(item).join(', ') || 'no category'}</Text>
                                    {(item.allergens ?? []).length > 0 ? (
                                        <TagRow><Tag tone="danger" icon="alert-circle" label={`Contains ${(item.allergens ?? []).join(', ')}`} /></TagRow>
                                    ) : null}
                                </View>
                            ))}
                        </Card>
                    ) : null}
                </VendorPage>
            )}

            {/* Time picker */}
            <Sheet
                visible={activeTimePicker !== null} onClose={() => setActiveTimePicker(null)}
                top={
                    <View style={s.sheetHead}>
                        <Text style={[t.title, { flex: 1 }]} accessibilityRole="header">Select {activeTimePicker === 'open' ? 'Opening' : 'Closing'} Time</Text>
                        <Button kind="quiet" label="Close" onPress={() => setActiveTimePicker(null)} />
                    </View>
                }
            >
                <ChipRow>
                    {TIME_SLOTS.map((item) => (
                        <Chip
                            key={item} label={item} active={item === (activeTimePicker === 'open' ? openTime : closeTime)}
                            onPress={() => {
                                if (activeTimePicker === 'open') setOpenTime(item);
                                else setCloseTime(item);
                                setActiveTimePicker(null);
                            }}
                        />
                    ))}
                </ChipRow>
            </Sheet>
        </View>
    );
}

/** v1.2: reward partner stall invitations */
function Invite({ invite, onRespond }: { invite: PartnerInvite; onRespond: (invite: PartnerInvite, accept: boolean) => void }) {
    if (invite.status === 'accepted') {
        return <Notice icon="checkmark-circle" title={`Reward partner stall for Desasiswa ${invite.desasiswa}`} />;
    }
    if (invite.status === 'declined') {
        return <Notice icon="close-circle-outline" title={`You declined being the partner stall for Desasiswa ${invite.desasiswa}`} />;
    }
    return (
        <Card tone="outlined">
            <CardLabel icon="mail-unread-outline" label="Partner stall invitation" />
            <Text style={t.title}>Desasiswa {invite.desasiswa}</Text>
            <Text style={[t.body, { marginBottom: S.md }]}>
                EcoBite would like your stall to hold reward items (containers, straws, merch) for students of
                Desasiswa {invite.desasiswa}. Students show a voucher QR; you scan it in the Scan tab and hand over the item.
            </Text>
            <View style={s.pair}>
                <Button style={s.half} kind="outline" label="Decline" onPress={() => onRespond(invite, false)} />
                <Button style={s.half} icon="checkmark" label="Accept" onPress={() => onRespond(invite, true)} />
            </View>
        </Card>
    );
}

function TimeButton({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
    return (
        <Pressable
            style={({ pressed }) => [s.time, pressed && { opacity: 0.6 }]} onPress={onPress}
            accessibilityRole="button" accessibilityLabel={`${label} ${value}. Change`}
        >
            <View style={{ flex: 1 }}>
                <Text style={[t.small, { color: C.inkSoft }]}>{label}</Text>
                <Text style={t.strong}>{value}</Text>
            </View>
            <Ionicons name="chevron-down" size={20} color={C.inkSoft} />
        </Pressable>
    );
}

const s = StyleSheet.create({
    group: { gap: S.lg },
    label: { marginBottom: S.xs },
    pair: { flexDirection: 'row', alignItems: 'flex-end', gap: S.md },
    half: { flex: 1, minWidth: 0 },
    time: {
        flex: 1, flexDirection: 'row', alignItems: 'center', gap: S.xs, minHeight: 56, paddingHorizontal: S.md, paddingVertical: S.xs,
        backgroundColor: C.card, borderWidth: 1.5, borderColor: C.field, borderRadius: R.control,
    },
    preset: { gap: S.xs, paddingVertical: S.md },
    presetHead: { flexDirection: 'row', gap: S.md },
    line: { borderTopWidth: 1, borderTopColor: C.line },
    sheetHead: { flexDirection: 'row', alignItems: 'center', gap: S.md, marginBottom: S.sm },
});
