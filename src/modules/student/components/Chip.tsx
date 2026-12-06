import React from 'react';
import { Text, TouchableOpacity, StyleSheet } from 'react-native';
import { COLORS } from '../constants';

interface Props {
    label: string;
    active: boolean;
    onPress: () => void;
    tone?: 'green' | 'red';
}

export default function Chip({ label, active, onPress, tone = 'green' }: Props) {
    const activeBg = tone === 'red' ? COLORS.red : COLORS.green;
    return (
        <TouchableOpacity
            style={[styles.chip, active && { backgroundColor: activeBg }]}
            onPress={onPress}
        >
            <Text style={[styles.text, active && styles.textActive]}>{label}</Text>
        </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
    chip: {
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: 16,
        backgroundColor: COLORS.border,
        marginRight: 6,
        marginBottom: 6,
    },
    text: { fontSize: 12, color: '#334155', fontWeight: '500' },
    textActive: { color: '#fff', fontWeight: '700' },
});
