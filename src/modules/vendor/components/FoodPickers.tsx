// Food categories and allergens, picked the same way on Drop and on Stall.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { C, Chip, ChipRow, S, t } from '../../../ui';
import { ALLERGEN_OPTIONS, FOOD_CATEGORIES } from '../foodOptions';

export function Label({ children, hint }: { children: string; hint?: string }) {
    return (
        <View style={s.label}>
            <Text style={t.strong}>{children}</Text>
            {hint ? <Text style={[t.small, { color: C.inkSoft }]}>{hint}</Text> : null}
        </View>
    );
}

const sentence = (word: string) => word[0].toUpperCase() + word.slice(1);

/** The first pick is the main category, used for the CO₂e factor. */
export function CategoryPicker({ picked, onToggle }: { picked: string[]; onToggle: (category: string) => void }) {
    return (
        <View>
            <Label hint="First pick sets the CO₂e factor (marked with a star).">Food categories (pick all that apply)</Label>
            <ChipRow>
                {FOOD_CATEGORIES.map((c) => (
                    <Chip
                        key={c} label={sentence(c)} active={picked.includes(c)} onPress={() => onToggle(c)}
                        icon={picked[0] === c ? 'star' : picked.includes(c) ? 'checkmark' : undefined}
                    />
                ))}
            </ChipRow>
        </View>
    );
}

export function AllergenPicker({ picked, onToggle }: { picked: string[]; onToggle: (allergen: string) => void }) {
    return (
        <View>
            <Label>Contains allergens (optional)</Label>
            <ChipRow>
                {ALLERGEN_OPTIONS.map((a) => (
                    <Chip key={a} tone="red" label={a} active={picked.includes(a)} onPress={() => onToggle(a)} icon={picked.includes(a) ? 'alert-circle' : undefined} />
                ))}
            </ChipRow>
        </View>
    );
}

const s = StyleSheet.create({ label: { marginBottom: S.sm } });
