import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, C, CardLabel, Checkbox, Notice, R, S, Sheet, t } from '../../../ui';

interface Props {
    visible: boolean;
    onClose: () => void;
    onConfirm: () => void;
    itemName: string;
    summary: string;     // "5 portions, RM 2.00, 45 mins"
    allergens: string[]; // shown here because the last tick is about them
}

export default function SafetyChecklistModal({ visible, onClose, onConfirm, itemName, summary, allergens }: Props) {
    const [tempChecked, setTempChecked] = useState(false);
    const [timeChecked, setTimeChecked] = useState(false);
    const [hygieneChecked, setHygieneChecked] = useState(false);

    // Every opening starts with empty boxes, so ticks for one dish never carry over to the next
    const [wasVisible, setWasVisible] = useState(visible);
    if (visible !== wasVisible) {
        setWasVisible(visible);
        if (visible) {
            setTempChecked(false);
            setTimeChecked(false);
            setHygieneChecked(false);
        }
    }

    const allPassed = tempChecked && timeChecked && hygieneChecked;

    function handleApprove() {
        if (!allPassed) return;
        setTempChecked(false);
        setTimeChecked(false);
        setHygieneChecked(false);
        onConfirm();
    }

    const checks = [
        { on: tempChecked, set: setTempChecked, text: 'Hot foods have been held above 60°C (or chilled foods below 5°C) prior to listing.' },
        { on: timeChecked, set: setTimeChecked, text: 'Food was freshly prepared today and shows zero signs of spoilage, odor, or contamination.' },
        { on: hygieneChecked, set: setHygieneChecked, text: 'All allergen tags (nuts, seafood, gluten, dairy, eggs, soy) are accurately declared.' },
    ];

    return (
        <Sheet visible={visible} onClose={onClose}>
            <CardLabel icon="shield-checkmark-outline" label="Mandatory food safety gate" />
            <Text style={t.title} accessibilityRole="header">Safe-handling verification</Text>
            <Text style={[t.body, { marginBottom: S.md }]}>
                Before publishing <Text style={t.strong}>{itemName}</Text> ({summary}), confirm compliance with USM food safety guidelines:
            </Text>
            <Notice
                icon={allergens.length ? 'alert-circle' : 'information-circle-outline'} tone={allergens.length ? 'danger' : 'warning'}
                title={allergens.length ? `You declared: ${allergens.join(', ')}` : 'You declared no allergens'}
            />
            {checks.map((c) => (
                <View key={c.text} style={[s.check, c.on && { borderColor: C.action }]}>
                    <Checkbox on={c.on} onPress={() => c.set(!c.on)} label={c.text} />
                </View>
            ))}
            <Text style={[t.small, s.count]}>{checks.filter((c) => c.on).length} of 3 confirmed</Text>
            <Button label="Verify & Publish" onPress={handleApprove} disabled={!allPassed} />
            <Button kind="quiet" label="Cancel" onPress={onClose} style={{ marginTop: S.sm }} />
        </Sheet>
    );
}

const s = StyleSheet.create({
    check: { borderWidth: 1.5, borderColor: C.line, borderRadius: R.control, paddingHorizontal: S.md, marginBottom: S.sm },
    count: { color: C.inkSoft, textAlign: 'center', marginBottom: S.sm },
});
