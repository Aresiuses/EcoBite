import React, { useState, useEffect } from 'react';
import { rm } from '../../../lib/money';
import {
    View, Text, TextInput, TouchableOpacity, ScrollView,
    StyleSheet, Alert, ActivityIndicator
} from 'react-native';
import { supabase } from '../../../lib/supabase';
import { Vendor, MenuPreset } from '../../../types/database';
import SafetyChecklistModal from '../components/SafetyChecklistModal';
import { validateExpiry, DemeritStatusCard, useDemeritStatus } from '../../food-safety';
import {
    FOOD_CATEGORIES, ALLERGEN_OPTIONS, categoriesOf, toggleInList, foodTypeOfCategories,
} from '../foodOptions';
const EXPIRY_WINDOWS_MIN = [30, 45, 60, 90];

// v1.1: most-used templates first, then most recently used, then A–Z.
function sortTemplates(list: MenuPreset[]): MenuPreset[] {
    return [...list].sort((a, b) =>
        (b.use_count ?? 0) - (a.use_count ?? 0)
        || new Date(b.last_used_at ?? 0).getTime() - new Date(a.last_used_at ?? 0).getTime()
        || a.item_name.localeCompare(b.item_name)
    );
}

function nearestWindow(minutes: number | null | undefined): number {
    if (!minutes) return 45;
    return EXPIRY_WINDOWS_MIN.reduce((best, m) => (Math.abs(m - minutes) < Math.abs(best - minutes) ? m : best));
}

export default function QuickDropScreen() {
    const [loading, setLoading] = useState(true);
    const [publishing, setPublishing] = useState(false);
    const [vendor, setVendor] = useState<Vendor | null>(null);
    const [presets, setPresets] = useState<MenuPreset[]>([]);

    // Listing Form State
    const [itemName, setItemName] = useState('');
    const [foodCategories, setFoodCategories] = useState<string[]>(['rice']); // v1.1 multi-select, first = main
    const [weightKg, setWeightKg] = useState('0.35');
    const [portions, setPortions] = useState(5);
    const [price, setPrice] = useState('2.00');
    const [isFree, setIsFree] = useState(false);
    const [selectedAllergens, setSelectedAllergens] = useState<string[]>([]);
    const [expiryMinutes, setExpiryMinutes] = useState(45);

    // Safety Modal Gate
    const [showSafetyModal, setShowSafetyModal] = useState(false);

    // v1.1 templates
    const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
    const [savingTemplate, setSavingTemplate] = useState(false);

    // v1.1 demerit status (food-safety module)
    const { status: demeritStatus } = useDemeritStatus();

    useEffect(() => {
        loadVendorAndPresets();
    }, []);

    // v1.3: an admin can reopen (or close) the stall while this screen is open
    const closed = demeritStatus?.is_suspended;
    useEffect(() => {
        if (closed === undefined) return;
        setVendor((v) => (v && !!v.is_suspended !== closed ? { ...v, is_suspended: closed } : v));
    }, [closed]);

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
            if (presetData) setPresets(sortTemplates(presetData));
        }
        setLoading(false);
    }

    // Fills the whole form from a template: dish, category, weight, price, portions, window, allergens.
    function applyPreset(preset: MenuPreset) {
        setItemName(preset.item_name);
        setFoodCategories(categoriesOf(preset).length ? categoriesOf(preset) : ['other']);
        setWeightKg(String(preset.default_weight_kg));
        setPrice(Number(preset.default_price).toFixed(2));
        setIsFree(Number(preset.default_price) === 0);
        setSelectedAllergens(preset.allergens || []);
        if (preset.default_portions) setPortions(preset.default_portions);
        setExpiryMinutes(nearestWindow(preset.default_expiry_minutes));
        setActiveTemplateId(preset.id);
    }

    // v1.1 "Drop again": fill from the template and go straight to the safety checklist.
    function dropFromTemplate(preset: MenuPreset) {
        applyPreset(preset);
        handlePrePublishCheck(preset.item_name);
    }

    function findTemplateByName(name: string): MenuPreset | undefined {
        const key = name.trim().toLowerCase();
        return presets.find((p) => p.item_name.trim().toLowerCase() === key);
    }

    // Saves the current form as a template (updates the template with the same dish name if there is one).
    async function saveAsTemplate() {
        if (!vendor) {
            Alert.alert('Profile Required', 'Please complete your Stall Profile first.');
            return;
        }
        if (!itemName.trim()) {
            Alert.alert('Missing Dish Name', 'Enter a dish name before saving a template.');
            return;
        }
        setSavingTemplate(true);
        const payload = {
            vendor_id: vendor.id,
            item_name: itemName.trim(),
            food_category: foodCategories[0],
            food_categories: foodCategories,
            default_weight_kg: parseFloat(weightKg) || 0.35,
            default_price: isFree ? 0 : (parseFloat(price) || 0),
            default_portions: portions,
            default_expiry_minutes: expiryMinutes,
            allergens: selectedAllergens,
            dietary_tags: vendor.halal_certified ? ['Halal'] : [],
        };
        const existing = findTemplateByName(itemName);
        const { data, error } = existing
            ? await supabase.from('menu_presets').update(payload).eq('id', existing.id).select().single()
            : await supabase.from('menu_presets').insert(payload).select().single();
        setSavingTemplate(false);

        if (error) {
            Alert.alert('Could Not Save Template', error.message);
            return;
        }
        const saved = data as MenuPreset;
        setPresets((prev) => sortTemplates([...prev.filter((p) => p.id !== saved.id), saved]));
        setActiveTemplateId(saved.id);
        Alert.alert(
            existing ? 'Template Updated' : 'Template Saved',
            `Next time, tap "${saved.item_name}" under Saved Templates to drop it again in seconds.`
        );
    }

    function confirmDeleteTemplate(preset: MenuPreset) {
        Alert.alert('Delete template?', `"${preset.item_name}" will be removed from your saved templates.`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Delete',
                style: 'destructive',
                onPress: async () => {
                    const { error } = await supabase.from('menu_presets').delete().eq('id', preset.id);
                    if (error) {
                        Alert.alert('Could Not Delete', error.message);
                        return;
                    }
                    setPresets((prev) => prev.filter((p) => p.id !== preset.id));
                    if (activeTemplateId === preset.id) setActiveTemplateId(null);
                },
            },
        ]);
    }

    function toggleAllergen(allergen: string) {
        setSelectedAllergens((prev) =>
            prev.includes(allergen) ? prev.filter((a) => a !== allergen) : [...prev, allergen]
        );
    }

    function handlePrePublishCheck(nameOverride?: string) {
        const name = nameOverride ?? itemName;
        if (!vendor) {
            Alert.alert('Profile Required', 'Please complete your Stall Profile first.');
            return;
        }
        if (vendor.is_suspended) {
            Alert.alert('Account Suspended', 'Your stall is closed pending a food safety review. You can appeal at the top of this page.');
            return;
        }
        if (!name.trim()) {
            Alert.alert('Missing Dish Name', 'Enter a dish name or tap a Saved Template.');
            return;
        }
        if (foodCategories.length === 0) {
            Alert.alert('Pick a Food Category', 'Choose at least one food category.');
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

        const expiryError = validateExpiry(new Date(expiresAt), foodTypeOfCategories(foodCategories));
        if (expiryError) {
            setPublishing(false);
            Alert.alert('Unsafe Pickup Window', expiryError);
            return;
        }

        const { error } = await supabase.from('listings').insert({
            vendor_id: vendor.id,
            item_name: itemName.trim(),
            food_category: foodCategories[0],
            food_categories: foodCategories,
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
            return;
        }

        // v1.1: count template usage so favourites float to the front
        const usedTemplate = findTemplateByName(itemName);
        if (usedTemplate) {
            supabase.rpc('mark_template_used', { p_template_id: String(usedTemplate.id) }).then(({ error: e }) => {
                if (e) console.warn('[vendor] mark_template_used failed:', e.message);
            });
            setPresets((prev) => sortTemplates(prev.map((p) =>
                p.id === usedTemplate.id
                    ? { ...p, use_count: (p.use_count ?? 0) + 1, last_used_at: new Date().toISOString() }
                    : p
            )));
        }

        const message = `${portions}x ${itemName} published for ${expiryMinutes} mins. Nearby students have been notified.`;
        if (usedTemplate) {
            Alert.alert('Surplus Drop Live!', message);
        } else {
            // Offer to keep this batch as a template for next time (form is kept until they choose).
            Alert.alert('Surplus Drop Live!', `${message}\n\nSave this batch as a template for next time?`, [
                { text: 'Not Now', style: 'cancel', onPress: resetForm },
                { text: 'Save Template', onPress: async () => { await saveAsTemplate(); resetForm(); } },
            ]);
            return;
        }
        resetForm();
    }

    function resetForm() {
        setItemName('');
        setPortions(5);
        setActiveTemplateId(null);
    }

    if (loading) return <ActivityIndicator style={{ flex: 1 }} size="large" color="#16a34a" />;

    return (
        <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
            <Text style={styles.header}>Quick Drop Surplus</Text>

            {/* v1.1: demerit points / suspension notice (renders nothing for a clean record) */}
            <DemeritStatusCard status={demeritStatus} />

            {/* v1.1 Saved Templates: tap to fill, "Drop again" to go straight to the safety check */}
            {presets.length > 0 ? (
                <>
                    <Text style={styles.label}>Saved Templates</Text>
                    <Text style={styles.hint}>Tap to fill the form · Drop again ⚡ to publish in 2 taps · Hold to delete</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                        {presets.map((p) => {
                            const active = activeTemplateId === p.id;
                            const isFreeTpl = Number(p.default_price) === 0;
                            return (
                                <TouchableOpacity
                                    key={p.id}
                                    style={[styles.presetChip, active && styles.presetChipActive]}
                                    onPress={() => applyPreset(p)}
                                    onLongPress={() => confirmDeleteTemplate(p)}
                                    delayLongPress={450}
                                >
                                    <Text style={styles.presetChipTitle} numberOfLines={1}>{p.item_name}</Text>
                                    <Text style={styles.presetChipSub}>
                                        {p.default_portions ?? 5}x · {isFreeTpl ? 'Free' : rm(p.default_price)}
                                        {' · '}{nearestWindow(p.default_expiry_minutes)}m
                                    </Text>
                                    {(p.use_count ?? 0) > 0 && (
                                        <Text style={styles.presetChipUses}>Used {p.use_count}x</Text>
                                    )}
                                    <TouchableOpacity
                                        style={styles.dropAgainBtn}
                                        onPress={() => dropFromTemplate(p)}
                                        disabled={publishing}
                                    >
                                        <Text style={styles.dropAgainText}>⚡ Drop again</Text>
                                    </TouchableOpacity>
                                </TouchableOpacity>
                            );
                        })}
                    </ScrollView>
                </>
            ) : (
                <View style={styles.emptyTemplates}>
                    <Text style={styles.emptyTemplatesText}>
                        Tip: fill in a dish you drop often, then tap "Save as Template" to reuse it next time in 2 taps.
                    </Text>
                </View>
            )}

            <Text style={styles.label}>Food Item Name</Text>
            <TextInput
                style={styles.input}
                placeholder="e.g., Nasi Lemak Ayam Berempah"
                value={itemName}
                onChangeText={(t) => {
                    setItemName(t);
                    if (activeTemplateId) setActiveTemplateId(null);
                }}
            />

            {/* Categories (multi-select). The first pick is the main category used for the CO₂e factor. */}
            <Text style={styles.label}>Food Categories (pick all that apply)</Text>
            <Text style={styles.hint}>First pick sets the CO₂e factor (marked ★).</Text>
            <View style={styles.chipRow}>
                {FOOD_CATEGORIES.map((cat) => {
                    const active = foodCategories.includes(cat);
                    const main = foodCategories[0] === cat;
                    return (
                        <TouchableOpacity
                            key={cat}
                            style={[styles.chip, active && styles.chipActive]}
                            onPress={() => setFoodCategories((prev) => toggleInList(prev, cat))}
                        >
                            <Text style={[styles.chipText, active && styles.chipTextActive]}>
                                {main ? '★ ' : active ? '✓ ' : ''}{cat.toUpperCase()}
                            </Text>
                        </TouchableOpacity>
                    );
                })}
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
                        {isFree ? `✓ Free Aid (${rm(0)})` : 'Make Free'}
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
                style={[styles.templateBtn, savingTemplate && { opacity: 0.6 }]}
                onPress={saveAsTemplate}
                disabled={savingTemplate}
            >
                <Text style={styles.templateBtnText}>
                    {savingTemplate
                        ? 'Saving…'
                        : itemName.trim() && findTemplateByName(itemName)
                            ? '↻ Update Saved Template'
                            : '☆ Save as Template'}
                </Text>
            </TouchableOpacity>

            <TouchableOpacity
                style={styles.publishBtn}
                onPress={() => handlePrePublishCheck()}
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
    hint: { fontSize: 11, color: '#64748b', marginBottom: 8, marginTop: -2 },
    presetChip: { backgroundColor: '#dcfce7', borderWidth: 1, borderColor: '#86efac', padding: 10, borderRadius: 10, marginRight: 8, width: 160 },
    presetChipActive: { borderColor: '#16a34a', borderWidth: 2 },
    presetChipTitle: { fontWeight: '700', color: '#14532d', fontSize: 13 },
    presetChipSub: { fontSize: 12, color: '#166534', marginTop: 2 },
    presetChipUses: { fontSize: 10, color: '#15803d', marginTop: 2, fontWeight: '600' },
    dropAgainBtn: { marginTop: 8, backgroundColor: '#16a34a', borderRadius: 8, paddingVertical: 6, alignItems: 'center' },
    dropAgainText: { color: '#fff', fontWeight: '800', fontSize: 12 },
    emptyTemplates: { backgroundColor: '#f1f5f9', borderRadius: 10, padding: 10, marginTop: 4 },
    emptyTemplatesText: { fontSize: 12, color: '#475569' },
    templateBtn: { borderWidth: 1, borderColor: '#16a34a', backgroundColor: '#fff', padding: 13, borderRadius: 10, alignItems: 'center', marginTop: 24 },
    templateBtnText: { color: '#16a34a', fontWeight: '700', fontSize: 14 },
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
    publishBtn: { backgroundColor: '#16a34a', padding: 15, borderRadius: 10, alignItems: 'center', marginTop: 12 },
    publishBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
