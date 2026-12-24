// v1.2: list of EcoBite legal pages; tap to read.
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import LegalDocModal from '../components/LegalDocModal';
import { LEGAL_DOCS, LegalDocId } from '../legalContent';
import { C, IconName, Notice, S, page, t } from '../../../ui';

const ICONS: Record<LegalDocId, IconName> = {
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
                <Notice key={d.id} icon={ICONS[d.id]} title={d.title} text={d.summary} onPress={() => setOpen(d.id)} />
            ))}
            <Text style={[t.small, { color: C.inkSoft }]}>
                These pages are drafts for the EcoBite student project and are not legal advice.
            </Text>
            <LegalDocModal docId={open} onClose={() => setOpen(null)} />
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: C.ground },
    content: { ...page, padding: S.lg, paddingBottom: S.xxl },
});
