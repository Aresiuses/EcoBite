// v1.2: list of EcoBite legal pages; tap to read.
import React, { useState } from 'react';
import { ScrollView, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import LegalDocModal from '../components/LegalDocModal';
import { LEGAL_DOCS, LegalDocId } from '../legalContent';
import { COLORS } from '../utils';

const ICONS: Record<LegalDocId, keyof typeof Ionicons.glyphMap> = {
    terms: 'document-text-outline',
    agreement: 'people-outline',
    disclaimer: 'alert-circle-outline',
    refund: 'cash-outline',
    privacy: 'lock-closed-outline',
};

export default function LegalScreen() {
    const [open, setOpen] = useState<LegalDocId | null>(null);
    return (
        <ScrollView style={styles.container} contentContainerStyle={styles.content}>
            {LEGAL_DOCS.map((d) => (
                <TouchableOpacity key={d.id} style={styles.row} onPress={() => setOpen(d.id)} activeOpacity={0.8}>
                    <View style={styles.icon}>
                        <Ionicons name={ICONS[d.id]} size={20} color={COLORS.green} />
                    </View>
                    <View style={{ flex: 1 }}>
                        <Text style={styles.title}>{d.title}</Text>
                        <Text style={styles.summary}>{d.summary}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={COLORS.muted} />
                </TouchableOpacity>
            ))}
            <Text style={styles.note}>
                These pages are drafts for the EcoBite student project and are not legal advice.
            </Text>
            <LegalDocModal docId={open} onClose={() => setOpen(null)} />
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bg },
    content: { padding: 16, paddingBottom: 40, gap: 10 },
    row: {
        flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: COLORS.card, borderRadius: 12,
        borderWidth: 1, borderColor: COLORS.border, padding: 14,
    },
    icon: { width: 38, height: 38, borderRadius: 10, backgroundColor: COLORS.greenLight, alignItems: 'center', justifyContent: 'center' },
    title: { fontSize: 15, fontWeight: '800', color: COLORS.text },
    summary: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
    note: { fontSize: 11, color: COLORS.muted, marginTop: 6 },
});
