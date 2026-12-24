import React, { useState, useEffect } from 'react';
import { rm } from '../../../lib/money';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { Vendor, MenuPreset } from '../../../types/database';
import { AllergenPicker, CategoryPicker, Label } from '../components/FoodPickers';
import SafetyChecklistModal from '../components/SafetyChecklistModal';
import VendorPage, { VendorLoading } from '../components/VendorPage';
import { validateExpiry, DemeritStatusCard, useDemeritStatus } from '../../food-safety';
import { categoriesOf, toggleInList, foodTypeOfCategories } from '../foodOptions';
import { Button, C, Card, Chip, ChipRow, Field, Notice, R, S, Stepper, Tag, t } from '../../../ui';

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

    if (loading) return <VendorLoading />;

    const blocked = !!vendor?.is_suspended; // the buttons still answer when pressed, and say why
    const priceText = isFree ? 'free' : rm(parseFloat(price) || 0);

    return (
        <VendorPage
            title="Quick Drop Surplus"
            // v1.1: demerit points / suspension notice (renders nothing for a clean record)
            top={<DemeritStatusCard status={demeritStatus} />}
            footer={
                <Button
                    label={publishing ? 'Publishing...' : 'Proceed to Safety Check & Publish'}
                    onPress={() => handlePrePublishCheck()} loading={publishing} unavailable={blocked}
                />
            }
        >
            {/* v1.1 Saved Templates: tap to fill, "Drop again" to go straight to the safety check */}
            {presets.length > 0 ? (
                <View style={s.templates}>
                    <Label hint="Tap to fill the form. Drop again to publish in 2 taps. Hold to delete.">Saved templates</Label>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.bleed} contentContainerStyle={s.templateRow}>
                        {presets.map((p) => {
                            const active = activeTemplateId === p.id;
                            return (
                                <View key={p.id} style={[s.template, active && { borderColor: C.ink }]}>
                                    <Pressable
                                        style={({ pressed }) => [s.templateInfo, pressed && { opacity: 0.6 }]}
                                        onPress={() => applyPreset(p)} onLongPress={() => confirmDeleteTemplate(p)} delayLongPress={450}
                                        accessibilityRole="button" accessibilityLabel={`Fill the form with ${p.item_name}`} aria-pressed={active}
                                    >
                                        <Text style={t.button} numberOfLines={2}>{p.item_name}</Text>
                                        <Text style={t.body}>
                                            {p.default_portions ?? 5} portions, {Number(p.default_price) === 0 ? 'Free' : rm(p.default_price)}
                                        </Text>
                                        <Text style={[t.small, { color: C.inkSoft }]}>
                                            {nearestWindow(p.default_expiry_minutes)} mins{(p.use_count ?? 0) > 0 ? `, used ${p.use_count}x` : ''}
                                        </Text>
                                        {active ? <Tag icon="checkmark" label="In the form" /> : null}
                                    </Pressable>
                                    <Button icon="flash" label="Drop again" onPress={() => dropFromTemplate(p)} disabled={publishing} unavailable={blocked} />
                                </View>
                            );
                        })}
                    </ScrollView>
                </View>
            ) : (
                <Notice
                    icon="bookmark-outline" title="Tip"
                    text={'Fill in a dish you drop often, then tap "Save as Template" to reuse it next time in 2 taps.'}
                />
            )}

            <Card style={s.group}>
                <Field
                    label="Food item name" placeholder="e.g., Nasi Lemak Ayam Berempah" value={itemName}
                    onChangeText={(text) => {
                        setItemName(text);
                        if (activeTemplateId) setActiveTemplateId(null);
                    }}
                />
                <CategoryPicker picked={foodCategories} onToggle={(cat) => setFoodCategories((prev) => toggleInList(prev, cat))} />
            </Card>

            <Card style={s.group}>
                <View style={s.portions}>
                    <Text style={[t.strong, { flex: 1 }]}>Surplus portions</Text>
                    <Stepper
                        label="Surplus portions" value={portions}
                        onLess={() => setPortions(Math.max(1, portions - 1))} onMore={() => setPortions(portions + 1)}
                    />
                </View>
                <View style={s.pair}>
                    <View style={[s.half, isFree && { opacity: 0.5 }]}>
                        <Field label="Surplus price (RM)" keyboardType="decimal-pad" editable={!isFree} value={isFree ? '0.00' : price} onChangeText={setPrice} />
                    </View>
                    <View style={s.half}>
                        <Field label="Kg per portion" accessibilityLabel="Weight per portion in kg" keyboardType="decimal-pad" value={weightKg} onChangeText={setWeightKg} />
                    </View>
                </View>
                <ChipRow>
                    <Chip label={isFree ? `Free Aid (${rm(0)})` : 'Make Free'} icon={isFree ? 'checkmark' : 'heart-outline'} active={isFree} onPress={() => setIsFree(!isFree)} />
                </ChipRow>
            </Card>

            <Card style={s.group}>
                {/* Safe Pickup Countdown Window (UC-FS01) */}
                <View>
                    <Label>Safe pickup window (time to discard)</Label>
                    <ChipRow>
                        {EXPIRY_WINDOWS_MIN.map((mins) => (
                            <Chip key={mins} label={`${mins} mins`} active={expiryMinutes === mins} onPress={() => setExpiryMinutes(mins)} />
                        ))}
                    </ChipRow>
                </View>
                {/* Allergen Tags (UC-FS03) */}
                <AllergenPicker picked={selectedAllergens} onToggle={toggleAllergen} />
            </Card>

            <Button
                kind="outline" onPress={saveAsTemplate} loading={savingTemplate}
                icon={itemName.trim() && findTemplateByName(itemName) ? 'refresh' : 'bookmark-outline'}
                label={itemName.trim() && findTemplateByName(itemName) ? 'Update Saved Template' : 'Save as Template'}
            />

            <SafetyChecklistModal
                visible={showSafetyModal}
                itemName={itemName}
                summary={`${portions} ${portions === 1 ? 'portion' : 'portions'}, ${priceText}, ${expiryMinutes} mins`}
                allergens={selectedAllergens}
                onClose={() => setShowSafetyModal(false)}
                onConfirm={publishListing}
            />
        </VendorPage>
    );
}

const s = StyleSheet.create({
    templates: { marginBottom: S.lg },
    bleed: { marginHorizontal: -S.lg },
    templateRow: { paddingHorizontal: S.lg, gap: S.md },
    template: { width: 216, backgroundColor: C.card, borderRadius: R.card, borderWidth: 2, borderColor: C.card, padding: S.md, gap: S.md },
    templateInfo: { flex: 1, gap: 2 },
    group: { gap: S.lg },
    portions: { flexDirection: 'row', alignItems: 'center', gap: S.md },
    pair: { flexDirection: 'row', alignItems: 'flex-end', gap: S.md },
    half: { flex: 1, minWidth: 0 },
});
