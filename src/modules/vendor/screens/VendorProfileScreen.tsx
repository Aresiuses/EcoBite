import React, { useState, useEffect } from 'react';
import { rm } from '../../../lib/money';
import {
    View, Text, TextInput, Switch, TouchableOpacity,
    ScrollView, StyleSheet, Alert, ActivityIndicator, Modal, FlatList
} from 'react-native';
import { supabase } from '../../../lib/supabase';
import { Vendor, MenuPreset } from '../../../types/database';
import { FOOD_CATEGORIES, ALLERGEN_OPTIONS, categoriesOf, toggleInList } from '../foodOptions';
import { DESASISWA_LIST } from '../../sustainability/constants';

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

    if (loading) return <ActivityIndicator style={{ flex: 1 }} size="large" color="#16a34a" />;

    return (
        <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
            <Text style={styles.header}>Stall Profile & Setup</Text>

            {/* v1.2: reward partner stall invitations */}
            {invites.map((inv) => (
                <View
                    key={inv.desasiswa}
                    style={[styles.inviteCard, inv.status === 'accepted' && styles.inviteAccepted, inv.status === 'declined' && styles.inviteDeclined]}
                >
                    {inv.status === 'invited' ? (
                        <>
                            <Text style={styles.inviteTitle}>Partner stall invitation · Desasiswa {inv.desasiswa}</Text>
                            <Text style={styles.inviteBody}>
                                EcoBite would like your stall to hold reward items (containers, straws, merch) for students of
                                Desasiswa {inv.desasiswa}. Students show a voucher QR; you scan it in the Scan tab and hand over the item.
                            </Text>
                            <View style={styles.row}>
                                <TouchableOpacity style={[styles.inviteBtn, { backgroundColor: '#16a34a' }]} onPress={() => respondInvite(inv, true)}>
                                    <Text style={styles.inviteBtnText}>Accept</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={[styles.inviteBtn, { backgroundColor: '#f1f5f9' }]} onPress={() => respondInvite(inv, false)}>
                                    <Text style={[styles.inviteBtnText, { color: '#334155' }]}>Decline</Text>
                                </TouchableOpacity>
                            </View>
                        </>
                    ) : inv.status === 'accepted' ? (
                        <Text style={styles.inviteTitle}>✅ Reward partner stall for Desasiswa {inv.desasiswa}</Text>
                    ) : (
                        <Text style={styles.inviteTitle}>You declined being the partner stall for Desasiswa {inv.desasiswa}</Text>
                    )}
                </View>
            ))}

            <Text style={styles.label}>Stall / Event Organizer Name</Text>
            <TextInput
                style={styles.input}
                placeholder="e.g., Gerai Nasi Campur Kak Ani"
                value={stallName}
                onChangeText={setStallName}
            />

            <Text style={styles.label}>Campus Dining Hub</Text>
            <View style={styles.chipRow}>
                {USM_CAFETERIA_HUBS.map((hub) => (
                    <TouchableOpacity
                        key={hub}
                        style={[styles.chip, campusHub === hub && styles.chipActive]}
                        onPress={() => setCampusHub(hub)}
                    >
                        <Text style={[styles.chipText, campusHub === hub && styles.chipTextActive]}>{hub}</Text>
                    </TouchableOpacity>
                ))}
            </View>

            {/* Operating Hours Dropdown Selectors */}
            <Text style={styles.label}>Operating Hours</Text>
            <View style={styles.row}>
                <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={styles.subLabel}>Opens At</Text>
                    <TouchableOpacity style={styles.dropdownBtn} onPress={() => setActiveTimePicker('open')}>
                        <Text style={styles.dropdownText}>{openTime}</Text>
                        <Text style={styles.dropdownArrow}>▼</Text>
                    </TouchableOpacity>
                </View>

                <View style={{ flex: 1 }}>
                    <Text style={styles.subLabel}>Closes At</Text>
                    <TouchableOpacity style={styles.dropdownBtn} onPress={() => setActiveTimePicker('close')}>
                        <Text style={styles.dropdownText}>{closeTime}</Text>
                        <Text style={styles.dropdownArrow}>▼</Text>
                    </TouchableOpacity>
                </View>
            </View>

            <Text style={styles.label}>Nearest Desasiswa</Text>
            <Text style={styles.subLabel}>Used to pick reward partner stalls for each desasiswa.</Text>
            <View style={styles.chipRow}>
                {DESASISWA_LIST.map((d) => (
                    <TouchableOpacity
                        key={d}
                        style={[styles.chip, desasiswa === d && styles.chipActive]}
                        onPress={() => setDesasiswa(desasiswa === d ? null : d)}
                    >
                        <Text style={[styles.chipText, desasiswa === d && styles.chipTextActive]}>{d}</Text>
                    </TouchableOpacity>
                ))}
            </View>

            <View style={styles.switchRow}>
                <Text style={styles.label}>Halal Certified Stall</Text>
                <Switch value={halalCertified} onValueChange={setHalalCertified} trackColor={{ true: '#16a34a' }} />
            </View>

            <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveProfile} disabled={saving}>
                <Text style={styles.primaryBtnText}>{saving ? 'Saving...' : 'Save Stall Profile'}</Text>
            </TouchableOpacity>

            {/* Menu Presets Section */}
            <Text style={[styles.header, { marginTop: 28 }]}>Quick Drop Menu Presets</Text>
            <Text style={styles.subtext}>Save frequent dishes to list surplus in 2 taps at closing time.</Text>

            <TextInput
                style={styles.input}
                placeholder="Dish Name (e.g., Ayam Masak Merah + Rice)"
                value={presetName}
                onChangeText={setPresetName}
            />

            <View style={styles.row}>
                <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={styles.label}>Est. Weight (kg)</Text>
                    <TextInput style={styles.input} keyboardType="decimal-pad" value={presetWeight} onChangeText={setPresetWeight} />
                </View>
                <View style={{ flex: 1 }}>
                    <Text style={styles.label}>Surplus Price (RM)</Text>
                    <TextInput style={styles.input} keyboardType="decimal-pad" value={presetPrice} onChangeText={setPresetPrice} />
                </View>
            </View>

            <Text style={styles.label}>Food Categories (pick all that apply)</Text>
            <Text style={styles.subLabel}>First pick sets the CO₂e factor (marked ★).</Text>
            <View style={styles.chipRow}>
                {FOOD_CATEGORIES.map((cat) => {
                    const active = presetCategories.includes(cat);
                    const main = presetCategories[0] === cat;
                    return (
                        <TouchableOpacity
                            key={cat}
                            style={[styles.chip, active && styles.chipActive]}
                            onPress={() => setPresetCategories((prev) => toggleInList(prev, cat))}
                        >
                            <Text style={[styles.chipText, active && styles.chipTextActive]}>
                                {main ? '★ ' : active ? '✓ ' : ''}{cat.toUpperCase()}
                            </Text>
                        </TouchableOpacity>
                    );
                })}
            </View>

            <Text style={styles.label}>Contains Allergens (Optional)</Text>
            <View style={styles.chipRow}>
                {ALLERGEN_OPTIONS.map((allergen) => {
                    const active = presetAllergens.includes(allergen);
                    return (
                        <TouchableOpacity
                            key={allergen}
                            style={[styles.chip, active && styles.allergenActive]}
                            onPress={() => setPresetAllergens((prev) => toggleInList(prev, allergen))}
                        >
                            <Text style={[styles.chipText, active && styles.chipTextActive]}>{allergen}</Text>
                        </TouchableOpacity>
                    );
                })}
            </View>

            <TouchableOpacity style={styles.secondaryBtn} onPress={handleAddPreset}>
                <Text style={styles.secondaryBtnText}>+ Add Menu Preset</Text>
            </TouchableOpacity>

            {presets.map((item) => (
                <View key={item.id} style={styles.presetCard}>
                    <Text style={styles.presetTitle}>{item.item_name}</Text>
                    <Text style={styles.presetMeta}>
                        {item.default_weight_kg} kg • {rm(item.default_price)} •{' '}
                        {categoriesOf(item).join(', ') || 'no category'}
                    </Text>
                    {(item.allergens ?? []).length > 0 && (
                        <Text style={styles.presetAllergens}>⚠ Contains {(item.allergens ?? []).join(', ')}</Text>
                    )}
                </View>
            ))}

            {/* Time Selection Dropdown Modal */}
            <Modal
                visible={activeTimePicker !== null}
                transparent
                animationType="fade"
                onRequestClose={() => setActiveTimePicker(null)}
            >
                <TouchableOpacity
                    style={styles.modalOverlay}
                    activeOpacity={1}
                    onPress={() => setActiveTimePicker(null)}
                >
                    <View style={styles.modalContent}>
                        <Text style={styles.modalTitle}>
                            Select {activeTimePicker === 'open' ? 'Opening' : 'Closing'} Time
                        </Text>
                        <FlatList
                            data={TIME_SLOTS}
                            keyExtractor={(item) => item}
                            style={{ maxHeight: 320 }}
                            renderItem={({ item }) => {
                                const isSelected = activeTimePicker === 'open' ? item === openTime : item === closeTime;
                                return (
                                    <TouchableOpacity
                                        style={[styles.timeOption, isSelected && styles.timeOptionSelected]}
                                        onPress={() => {
                                            if (activeTimePicker === 'open') setOpenTime(item);
                                            else setCloseTime(item);
                                            setActiveTimePicker(null);
                                        }}
                                    >
                                        <Text style={[styles.timeOptionText, isSelected && styles.timeOptionTextSelected]}>
                                            {item}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            }}
                        />
                    </View>
                </TouchableOpacity>
            </Modal>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f8fafc', padding: 20 },
    header: { fontSize: 20, fontWeight: '700', color: '#0f172a', marginBottom: 12 },
    subtext: { fontSize: 13, color: '#64748b', marginBottom: 12 },
    label: { fontSize: 14, fontWeight: '600', color: '#334155', marginBottom: 6, marginTop: 10 },
    subLabel: { fontSize: 12, color: '#64748b', marginBottom: 4 },
    input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 12, fontSize: 15 },
    dropdownBtn: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 12
    },
    dropdownText: { fontSize: 15, color: '#0f172a', fontWeight: '500' },
    dropdownArrow: { fontSize: 12, color: '#64748b' },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
    chip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16, backgroundColor: '#e2e8f0' },
    chipActive: { backgroundColor: '#16a34a' },
    chipText: { fontSize: 12, color: '#334155' },
    chipTextActive: { color: '#fff', fontWeight: '600' },
    allergenActive: { backgroundColor: '#ea580c' },
    inviteCard: { backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a', borderRadius: 12, padding: 12, marginBottom: 12, gap: 8 },
    inviteAccepted: { backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' },
    inviteDeclined: { backgroundColor: '#f8fafc', borderColor: '#e2e8f0' },
    inviteTitle: { fontSize: 14, fontWeight: '800', color: '#0f172a' },
    inviteBody: { fontSize: 12, color: '#334155', lineHeight: 17 },
    inviteBtn: { flex: 1, paddingVertical: 10, borderRadius: 8, alignItems: 'center', marginRight: 8 },
    inviteBtnText: { color: '#fff', fontWeight: '800' },
    presetAllergens: { fontSize: 12, color: '#c2410c', marginTop: 2, fontWeight: '600' },
    switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 14 },
    primaryBtn: { backgroundColor: '#16a34a', padding: 14, borderRadius: 10, alignItems: 'center', marginTop: 8 },
    primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
    secondaryBtn: { backgroundColor: '#0f172a', padding: 12, borderRadius: 10, alignItems: 'center', marginTop: 10, marginBottom: 14 },
    secondaryBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },
    row: { flexDirection: 'row' },
    presetCard: { backgroundColor: '#fff', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 8 },
    presetTitle: { fontSize: 15, fontWeight: '600', color: '#0f172a' },
    presetMeta: { fontSize: 13, color: '#64748b', marginTop: 2 },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.5)', justifyContent: 'center', padding: 24 },
    modalContent: { backgroundColor: '#fff', borderRadius: 12, padding: 16 },
    modalTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a', marginBottom: 12, textAlign: 'center' },
    timeOption: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 8 },
    timeOptionSelected: { backgroundColor: '#dcfce7' },
    timeOptionText: { fontSize: 15, color: '#334155', textAlign: 'center' },
    timeOptionTextSelected: { color: '#16a34a', fontWeight: '700' },
});
