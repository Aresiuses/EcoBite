// UC-FS04: post-claim quality incident report
import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { Button, Field, Notice, Radio, S, page, t } from '../../../ui';

const ISSUES = [
  { key: 'spoiled', label: 'Spoiled or smelled off' },
  { key: 'undercooked', label: 'Undercooked' },
  { key: 'foreign_object', label: 'Foreign object in food' },
  { key: 'wrong_item', label: 'Not what was listed' },
  { key: 'other', label: 'Something else' },
] as const;

type Props = {
  reservationId: string;
  listingId: string;
  vendorId: string;
  onDone: () => void;
};

export default function ReportIncidentScreen({ reservationId, listingId, vendorId, onDone }: Props) {
  const [issue, setIssue] = useState<(typeof ISSUES)[number]['key'] | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!issue) return Alert.alert('Pick an issue', 'Choose what went wrong with your meal.');
    setBusy(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) throw new Error('You need to be signed in to report a problem.');

      const { error } = await supabase.from('quality_reports').insert({
        reservation_id: reservationId,
        listing_id: listingId,
        vendor_id: vendorId,
        reporter_id: uid,
        issue_type: issue,
        description: details.trim() || null,
      });

      if (error) {
        // 23505 = unique violation (already reported this reservation)
        const msg = error.code === '23505' ? 'You already reported this meal.' : error.message;
        throw new Error(msg);
      }
      Alert.alert('Report sent', 'Thanks. This batch has been closed. If more than one student reports the same stall, it is suspended until an admin reviews it.', [
        { text: 'OK', onPress: onDone },
      ]);
    } catch (e: any) {
      Alert.alert('Couldn’t send report', e.message ?? 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
      <Text style={[t.display, { marginBottom: S.md }]} accessibilityRole="header">Report a food problem</Text>
      <Notice icon="medkit-outline" tone="danger" title="If you feel unwell, stop eating and seek medical help first." />

      {ISSUES.map((i) => <Radio key={i.key} label={i.label} on={issue === i.key} onPress={() => setIssue(i.key)} />)}

      <Field label="Tell us more (optional)" value={details} onChangeText={setDetails} multiline maxLength={500} />
      <Button style={{ marginTop: S.lg }} label="Send report" onPress={submit} loading={busy} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { ...page, paddingHorizontal: S.lg, paddingBottom: S.xxl },
});
