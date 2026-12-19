import React, { useState, useEffect } from 'react';
import {
    View, Text, TextInput, TouchableOpacity, ScrollView,
    StyleSheet, Alert, ActivityIndicator
} from 'react-native';
import { supabase } from '../../../lib/supabase';
import { Vendor, MenuPreset } from '../../../types/database';
import SafetyChecklistModal from '../components/SafetyChecklistModal';
import { validateExpiry, foodTypeFromCategory } from '../../food-safety';

const FOOD_CATEGORIES: MenuPreset['food_category'][] = [
    'rice', 'chicken', 'vegetables', 'noodles', 'beverages', 'other'
];

const ALLERGEN_OPTIONS = ['Nuts', 'Seafood', 'Gluten', 'Dairy', 'Eggs', 'Soy'];
const EXPIRY_WINDOWS_MIN = [30, 45, 60, 90];

export default function QuickDropScreen() {
    const [loading, setLoading] = useState(true);
    const [publishing, setPublishing] = useState(false);
    const [vendor, setVendor] = useState<Vendor | null>(null);
    const [presets, setPresets] = useState<MenuPreset[]>([]);

    // Listing Form State
    const [itemName, setItemName] = useState('');
    const [foodCategory, setFoodCategory] = useState<MenuPreset['food_category']>('rice');
    const [weightKg, setWeightKg] = useState('0.35');
    const [portions, setPortions] = useState(5);
    const [price, setPrice] = useState('2.00');
    const [isFree, setIsFree] = useState(false);
    const [selectedAllergens, setSelectedAllergens] = useState<string[]>([]);
    const [expiryMinutes, setExpiryMinutes] = useState(45);

    // Safety Modal Gate
    const [showSafetyModal, setShowSafetyModal] = useState(false);

    useEffect(() => {
        loadVendorAndPresets();
    }, []);

    async function loadVendorAndPresets() {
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
            const { data: presetData } = await supabase
                .from('menu_presets')
                .select('*')
                .eq('vendor_id', vendorData.id);
            if (presetData) setPresets(presetData);
        }
        setLoading(false);
    }

    function applyPreset(preset: MenuPreset) {
        setItemName(preset.item_name);
        setFoodCategory(preset.food_category);
        setWeightKg(String(preset.default_weight_kg));
        setPrice(Number(preset.default_price).toFixed(2));
        setIsFree(Number(preset.default_price) === 0);
        setSelectedAllergens(preset.allergens || []);
    }

    function toggleAllergen(allergen: string) {
        setSelectedAllergens((prev) =>
            prev.includes(allergen) ? prev.filter((a) => a !== allergen) : [...prev, allergen]
        );
    }

    function handlePrePublishCheck() {
        if (!vendor) {
            Alert.alert('Profile Required', 'Please complete your Stall Profile first.');
            return;
        }
        if (vendor.is_suspended) {
            Alert.alert('Account Suspended', 'Your stall is temporarily suspended pending a food safety review.');
            return;
        }
        if (!itemName.trim()) {
            Alert.alert('Missing Dish Name', 'Enter a dish name or tap a Menu Preset.');
            return;
        }
        if (portions <= 0) {
            Alert.alert('Invalid Quantity', 'Portions must be at least 1.');
            return;
        }
        // Trigger Mandatory Safety Checklist Modal (UC-FS02)
        setShowSafetyModal(true);
    }

    async function publishListing() {
        setShowSafetyModal(false);
        if (!vendor) return;

        setPublishing(true);
        const expiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000).toISOString();

        const expiryError = validateExpiry(new Date(expiresAt), foodTypeFromCategory(foodCategory));
        if (expiryError) {
            Alert.alert('Unsafe Pickup Window', expiryError);
            return;
        }

        const { error } = await supabase.from('listings').insert({
            vendor_id: vendor.id,
            item_name: itemName.trim(),
            food_category: foodCategory,
            weight_per_portion_kg: parseFloat(weightKg) || 0.35,
            total_portions: portions,
            remaining_portions: portions,
            discounted_price: isFree ? 0 : (parseFloat(price) || 0),
            dietary_tags: vendor.halal_certified ? ['Halal'] : [],
            allergens: selectedAllergens,
            safety_checklist_passed: true,
            expires_at: expiresAt,
            status: 'active',
        });

        setPublishing(false);

        if (error) {
            Alert.alert('Publish Failed', error.message);
        } else {
            Alert.alert(
                'Surplus Drop Live!',
                `${portions}x ${itemName} published for ${expiryMinutes} mins. Nearby students have been notified.`
            );
            setItemName('');
            setPortions(5);
        }
    }

    if (loading) return <ActivityIndicator style={{ flex: 1 }} size="large" color="#16a34a" />;

    return (
        <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
            <Text style={styles.header}>Quick Drop Surplus</Text>

            {/* 1-Tap Presets */}
            {presets.length > 0 && (
                <>
                    <Text style={styles.label}>1-Tap Menu Presets</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                        {presets.map((p) => (
                            <TouchableOpacity key={p.id} style={styles.presetChip} onPress={() => applyPreset(p)}>
                                <Text style={styles.presetChipTitle}>{p.item_name}</Text>
                                <Text style={styles.presetChipSub}>RM {Number(p.default_price).toFixed(2)}</Text>
                            </TouchableOpacity>
                        ))}
                    </ScrollView>
                </>
            )}

            <Text style={styles.label}>Food Item Name</Text>
            <TextInput
                style={styles.input}
                placeholder="e.g., Nasi Lemak Ayam Berempah"
                value={itemName}
                onChangeText={setItemName}
            />

            {/* Category & Weight (For Module 3 CO2e Calculator) */}
            <Text style={styles.label}>Food Category (CO₂e Factor)</Text>
            <View style={styles.chipRow}>
                {FOOD_CATEGORIES.map((cat) => (
                    <TouchableOpacity
                        key={cat}
                        style={[styles.chip, foodCategory === cat && styles.chipActive]}
                        onPress={() => setFoodCategory(cat)}
                    >
                        <Text style={[styles.chipText, foodCategory === cat && styles.chipTextActive]}>
                            {cat.toUpperCase()}
                        </Text>
                    </TouchableOpacity>
                ))}
            </View>

            {/* Portion Stepper & Weight */}
            <View style={styles.row}>
                <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={styles.label}>Surplus Portions</Text>
                    <View style={styles.stepperRow}>
                        <TouchableOpacity style={styles.stepBtn} onPress={() => setPortions(Math.max(1, portions - 1))}>
                            <Text style={styles.stepBtnText}>-</Text>
                        </TouchableOpacity>
                        <Text style={styles.stepCount}>{portions}</Text>
                        <TouchableOpacity style={styles.stepBtn} onPress={() => setPortions(portions + 1)}>
                            <Text style={styles.stepBtnText}>+</Text>
                        </TouchableOpacity>
                    </View>
                </View>

                <View style={{ flex: 1 }}>
                    <Text style={styles.label}>Weight / Portion (kg)</Text>
                    <TextInput
                        style={styles.input}
                        keyboardType="decimal-pad"
                        value={weightKg}
                        onChangeText={setWeightKg}
                    />
                </View>
            </View>

            {/* Discounted Price or Free Claim */}
            <Text style={styles.label}>Surplus Price (RM)</Text>
            <View style={styles.row}>
                <TextInput
                    style={[styles.input, { flex: 1, marginRight: 10 }, isFree && styles.inputDisabled]}
                    keyboardType="decimal-pad"
                    editable={!isFree}
                    value={isFree ? '0.00' : price}
                    onChangeText={setPrice}
                />
                <TouchableOpacity
                    style={[styles.freeToggle, isFree && styles.freeToggleActive]}
                    onPress={() => setIsFree(!isFree)}
                >
                    <Text style={[styles.freeToggleText, isFree && { color: '#fff' }]}>
                        {isFree ? '✓ Free Aid (RM 0)' : 'Make Free'}
                    </Text>
                </TouchableOpacity>
            </View>

            {/* Safe Pickup Countdown Window (UC-FS01) */}
            <Text style={styles.label}>Safe Pickup Window (Time-to-Discard)</Text>
            <View style={styles.chipRow}>
                {EXPIRY_WINDOWS_MIN.map((mins) => (
                    <TouchableOpacity
                        key={mins}
                        style={[styles.chip, expiryMinutes === mins && styles.chipActive]}
                        onPress={() => setExpiryMinutes(mins)}
                    >
                        <Text style={[styles.chipText, expiryMinutes === mins && styles.chipTextActive]}>
                            {mins} mins
                        </Text>
                    </TouchableOpacity>
                ))}
            </View>

            {/* Allergen Tags (UC-FS03) */}
            <Text style={styles.label}>Contains Allergens (Optional)</Text>
            <View style={styles.chipRow}>
                {ALLERGEN_OPTIONS.map((allergen) => {
                    const active = selectedAllergens.includes(allergen);
                    return (
                        <TouchableOpacity
                            key={allergen}
                            style={[styles.chip, active && styles.allergenActive]}
                            onPress={() => toggleAllergen(allergen)}
                        >
                            <Text style={[styles.chipText, active && styles.chipTextActive]}>{allergen}</Text>
                        </TouchableOpacity>
                    );
                })}
            </View>

            <TouchableOpacity
                style={styles.publishBtn}
                onPress={handlePrePublishCheck}
                disabled={publishing}
            >
                <Text style={styles.publishBtnText}>
                    {publishing ? 'Publishing...' : 'Proceed to Safety Check & Publish'}
                </Text>
            </TouchableOpacity>

            <SafetyChecklistModal
                visible={showSafetyModal}
                itemName={itemName}
                onClose={() => setShowSafetyModal(false)}
                onConfirm={publishListing}
            />
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f8fafc', padding: 20 },
    header: { fontSize: 22, fontWeight: '700', color: '#0f172a', marginBottom: 12 },
    label: { fontSize: 14, fontWeight: '600', color: '#334155', marginBottom: 6, marginTop: 12 },
    input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 12, fontSize: 15 },
    inputDisabled: { backgroundColor: '#e2e8f0', color: '#64748b' },
    presetChip: { backgroundColor: '#dcfce7', borderWidth: 1, borderColor: '#86efac', padding: 10, borderRadius: 10, marginRight: 8 },
    presetChipTitle: { fontWeight: '700', color: '#14532d', fontSize: 13 },
    presetChipSub: { fontSize: 12, color: '#166534', marginTop: 2 },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: 16, backgroundColor: '#e2e8f0' },
    chipActive: { backgroundColor: '#16a34a' },
    allergenActive: { backgroundColor: '#ea580c' },
    chipText: { fontSize: 12, color: '#334155', fontWeight: '500' },
    chipTextActive: { color: '#fff', fontWeight: '700' },
    row: { flexDirection: 'row', alignItems: 'center' },
    stepperRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, justifyContent: 'space-between', padding: 4 },
    stepBtn: { width: 38, height: 38, backgroundColor: '#f1f5f9', borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
    stepBtnText: { fontSize: 20, fontWeight: '700', color: '#0f172a' },
    stepCount: { fontSize: 17, fontWeight: '700', color: '#0f172a' },
    freeToggle: { paddingVertical: 13, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, borderColor: '#16a34a', backgroundColor: '#fff' },
    freeToggleActive: { backgroundColor: '#16a34a' },
    freeToggleText: { fontWeight: '700', color: '#16a34a', fontSize: 13 },
    publishBtn: { backgroundColor: '#16a34a', padding: 15, borderRadius: 10, alignItems: 'center', marginTop: 24 },
    publishBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});