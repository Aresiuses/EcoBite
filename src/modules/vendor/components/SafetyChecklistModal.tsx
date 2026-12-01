import React, { useState } from 'react';
import {
    Modal, View, Text, TouchableOpacity, StyleSheet
} from 'react-native';

interface Props {
    visible: boolean;
    onClose: () => void;
    onConfirm: () => void;
    itemName: string;
}

export default function SafetyChecklistModal({ visible, onClose, onConfirm, itemName }: Props) {
    const [tempChecked, setTempChecked] = useState(false);
    const [timeChecked, setTimeChecked] = useState(false);
    const [hygieneChecked, setHygieneChecked] = useState(false);

    const allPassed = tempChecked && timeChecked && hygieneChecked;

    function handleApprove() {
        if (!allPassed) return;
        setTempChecked(false);
        setTimeChecked(false);
        setHygieneChecked(false);
        onConfirm();
    }

    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
            <View style={styles.overlay}>
                <View style={styles.card}>
                    <Text style={styles.badge}>MANDATORY FOOD SAFETY GATE</Text>
                    <Text style={styles.title}>Safe-Handling Verification</Text>
                    <Text style={styles.subtitle}>
                        Before publishing <Text style={{ fontWeight: '700' }}>{itemName}</Text>, confirm compliance with USM food safety guidelines:
                    </Text>

                    <TouchableOpacity style={styles.checkRow} onPress={() => setTempChecked(!tempChecked)}>
                        <View style={[styles.checkbox, tempChecked && styles.checkboxActive]}>
                            {tempChecked && <Text style={styles.checkmark}>✓</Text>}
                        </View>
                        <Text style={styles.checkText}>
                            Hot foods have been held above 60°C (or chilled foods below 5°C) prior to listing.
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity style={styles.checkRow} onPress={() => setTimeChecked(!timeChecked)}>
                        <View style={[styles.checkbox, timeChecked && styles.checkboxActive]}>
                            {timeChecked && <Text style={styles.checkmark}>✓</Text>}
                        </View>
                        <Text style={styles.checkText}>
                            Food was freshly prepared today and shows zero signs of spoilage, odor, or contamination.
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity style={styles.checkRow} onPress={() => setHygieneChecked(!hygieneChecked)}>
                        <View style={[styles.checkbox, hygieneChecked && styles.checkboxActive]}>
                            {hygieneChecked && <Text style={styles.checkmark}>✓</Text>}
                        </View>
                        <Text style={styles.checkText}>
                            All allergen tags (nuts, seafood, gluten, dairy) are accurately declared.
                        </Text>
                    </TouchableOpacity>

                    <View style={styles.btnRow}>
                        <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
                            <Text style={styles.cancelText}>Cancel</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.confirmBtn, !allPassed && styles.confirmBtnDisabled]}
                            disabled={!allPassed}
                            onPress={handleApprove}
                        >
                            <Text style={styles.confirmText}>Verify & Publish</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.6)', justifyContent: 'center', padding: 20 },
    card: { backgroundColor: '#fff', borderRadius: 14, padding: 20 },
    badge: { fontSize: 11, fontWeight: '800', color: '#dc2626', letterSpacing: 0.6, marginBottom: 4 },
    title: { fontSize: 20, fontWeight: '700', color: '#0f172a', marginBottom: 6 },
    subtitle: { fontSize: 13, color: '#475569', marginBottom: 16, lineHeight: 18 },
    checkRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 14, gap: 10 },
    checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: '#94a3b8', alignItems: 'center', justifyContent: 'center', marginTop: 2 },
    checkboxActive: { backgroundColor: '#16a34a', borderColor: '#16a34a' },
    checkmark: { color: '#fff', fontWeight: '800', fontSize: 14 },
    checkText: { flex: 1, fontSize: 13, color: '#1e293b', lineHeight: 18 },
    btnRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
    cancelBtn: { flex: 1, padding: 13, borderRadius: 10, backgroundColor: '#f1f5f9', alignItems: 'center' },
    cancelText: { color: '#475569', fontWeight: '600' },
    confirmBtn: { flex: 2, padding: 13, borderRadius: 10, backgroundColor: '#16a34a', alignItems: 'center' },
    confirmBtnDisabled: { backgroundColor: '#94a3b8' },
    confirmText: { color: '#fff', fontWeight: '700' },
});