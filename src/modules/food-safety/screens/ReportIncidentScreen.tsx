// UC-FS04: post-claim quality incident report
import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, Alert, ActivityIndicator, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';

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
      <Text style={s.h1}>Report a food problem</Text>
      <Text style={s.sub}>If you feel unwell, stop eating and seek medical help first.</Text>

      {ISSUES.map((i) => {
        const on = issue === i.key;
        return (
          <Pressable key={i.key} onPress={() => setIssue(i.key)} style={[s.row, on && s.rowOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
            <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? '#B42318' : '#98A2B3'} />
            <Text style={s.rowText}>{i.label}</Text>
          </Pressable>
        );
      })}

      <TextInput
        style={s.input}
        placeholder="Tell us more (optional)"
        value={details}
        onChangeText={setDetails}
        multiline
        maxLength={500}
      />

      <Pressable style={[s.btn, busy && { opacity: 0.6 }]} onPress={submit} disabled={busy}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Send report</Text>}
      </Pressable>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 20 },
  h1: { fontSize: 22, fontWeight: '700' },
  sub: { color: '#667085', marginTop: 4, marginBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#EAECF0', marginBottom: 8 },
  rowOn: { borderColor: '#B42318', backgroundColor: '#FEF3F2' },
  rowText: { fontSize: 15, flex: 1 },
  input: { minHeight: 90, borderWidth: 1, borderColor: '#D0D5DD', borderRadius: 12, padding: 12, marginTop: 8, textAlignVertical: 'top' },
  btn: { backgroundColor: '#B42318', borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 16 },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 16 },
});
