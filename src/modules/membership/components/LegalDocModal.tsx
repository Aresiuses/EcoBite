// Full-screen reader for one legal page (Terms, User Agreement, Disclaimer, Refund Policy, Privacy).
import React from 'react';
import { Modal, View, Text, ScrollView, TouchableOpacity, StyleSheet, Platform, StatusBar } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getLegalDoc, LegalDocId } from '../legalContent';
import { COLORS } from '../utils';

interface Props {
    docId: LegalDocId | null;
    onClose: () => void;
}

export default function LegalDocModal({ docId, onClose }: Props) {
    const doc = docId ? getLegalDoc(docId) : null;
    return (
        <Modal visible={!!doc} animationType="slide" onRequestClose={onClose}>
            <View style={styles.container}>
                <View style={styles.header}>
                    <TouchableOpacity onPress={onClose} hitSlop={10} style={styles.back}>
                        <Ionicons name="chevron-back" size={20} color={COLORS.text} />
                        <Text style={styles.backText}>Back</Text>
                    </TouchableOpacity>
                </View>
                {doc ? (
                    <ScrollView contentContainerStyle={styles.body}>
                        <Text style={styles.title}>{doc.title}</Text>
                        <Text style={styles.updated}>Last updated {doc.updated}</Text>
                        {doc.sections.map((sec) => (
                            <View key={sec.heading} style={styles.section}>
                                <Text style={styles.heading}>{sec.heading}</Text>
                                {sec.body.map((p, i) => (
                                    <Text key={i} style={styles.para}>{p}</Text>
                                ))}
                            </View>
                        ))}
                        <Text style={styles.draft}>
                            Draft for the EcoBite student project. Not legal advice.
                        </Text>
                    </ScrollView>
                ) : null}
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1, backgroundColor: '#fff',
        paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 44,
    },
    header: { paddingHorizontal: 16, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: COLORS.border },
    back: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 8 },
    backText: { fontSize: 15, fontWeight: '700', color: COLORS.text },
    body: { padding: 20, paddingBottom: 48 },
    title: { fontSize: 22, fontWeight: '800', color: COLORS.text },
    updated: { fontSize: 12, color: COLORS.muted, marginTop: 4, marginBottom: 8 },
    section: { marginTop: 14 },
    heading: { fontSize: 15, fontWeight: '800', color: COLORS.text, marginBottom: 6 },
    para: { fontSize: 14, color: '#334155', lineHeight: 21, marginBottom: 8 },
    draft: { fontSize: 11, color: COLORS.muted, marginTop: 20, fontStyle: 'italic' },
});
