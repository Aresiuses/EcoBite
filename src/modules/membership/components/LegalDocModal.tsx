// Full-screen reader for one legal page (Terms, User Agreement, Disclaimer, Refund Policy, Privacy).
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { getLegalDoc, LegalDocId } from '../legalContent';
import { C, FullSheet, S, page, t } from '../../../ui';

interface Props {
    docId: LegalDocId | null;
    onClose: () => void;
}

export default function LegalDocModal({ docId, onClose }: Props) {
    const doc = docId ? getLegalDoc(docId) : null;
    return (
        <FullSheet visible={!!doc} onClose={onClose}>
            {doc ? (
                <ScrollView style={{ backgroundColor: C.card }} contentContainerStyle={styles.body}>
                    <Text style={t.display} accessibilityRole="header">{doc.title}</Text>
                    <Text style={[t.small, { color: C.inkSoft }]}>Last updated {doc.updated}</Text>
                    {doc.sections.map((sec) => (
                        <View key={sec.heading} style={styles.section}>
                            <Text style={t.title} accessibilityRole="header">{sec.heading}</Text>
                            {sec.body.map((p, i) => <Text key={i} style={t.body}>{p}</Text>)}
                        </View>
                    ))}
                    <Text style={[t.small, styles.draft]}>
                        Draft for the EcoBite student project. Not legal advice.
                    </Text>
                </ScrollView>
            ) : null}
        </FullSheet>
    );
}

const styles = StyleSheet.create({
    body: { ...page, padding: S.lg, paddingBottom: S.xxl },
    section: { marginTop: S.xl, gap: S.sm },
    draft: { color: C.inkSoft, marginTop: S.xl },
});
