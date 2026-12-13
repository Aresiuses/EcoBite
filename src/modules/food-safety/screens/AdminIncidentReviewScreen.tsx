// UC-FS04 (Admin actor): review open reports, uphold or dismiss.
// Only works for users whose profiles.role = 'admin' (enforced by the database).
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, FlatList, Pressable, StyleSheet, Alert, RefreshControl } from 'react-native';
import { supabase } from '../../../lib/supabase';

type Report = {
  id: string;
  issue_type: string;
  description: string | null;
  created_at: string;
  vendors: any;
  listings: any;
};

export default function AdminIncidentReviewScreen() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('quality_reports')
      .select('id, issue_type, description, created_at, vendors(stall_name), listings(item_name)')
      .eq('status', 'open')
      .order('created_at', { ascending: false });
    if (error) Alert.alert('Couldn’t load reports', error.message);
    setReports((data as any) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const review = async (id: string, decision: 'upheld' | 'dismissed') => {
    const { error } = await supabase.rpc('admin_review_report', { p_report_id: id, p_decision: decision, p_note: null });
    if (error) return Alert.alert('Couldn’t save decision', error.message);
    load();
  };

  const itemName = (l: any) => (Array.isArray(l) ? l[0] : l)?.item_name ?? 'Unknown item';

  const vendorName = (v: any) => {
    const row = Array.isArray(v) ? v[0] : v;
    return row?.stall_name ?? 'Unknown stall';
  };

  return (
    <FlatList
      data={reports}
      keyExtractor={(r) => r.id}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      contentContainerStyle={{ padding: 16 }}
      ListEmptyComponent={<Text style={s.empty}>No open reports. Pull down to refresh.</Text>}
      renderItem={({ item }) => (
        <View style={s.card}>
          <Text style={s.title}>{vendorName(item.vendors)}</Text>
          <Text style={s.meta}>{itemName(item.listings)} · {item.issue_type.replace('_', ' ')} · {new Date(item.created_at).toLocaleString()}</Text>
          {!!item.description && <Text style={s.body}>{item.description}</Text>}
          <View style={s.row}>
            <Pressable style={[s.btn, s.uphold]} onPress={() => review(item.id, 'upheld')}><Text style={s.btnText}>Uphold</Text></Pressable>
            <Pressable style={[s.btn, s.dismiss]} onPress={() => review(item.id, 'dismissed')}><Text style={[s.btnText, { color: '#344054' }]}>Dismiss</Text></Pressable>
          </View>
        </View>
      )}
    />
  );
}

const s = StyleSheet.create({
  card: { borderWidth: 1, borderColor: '#EAECF0', borderRadius: 12, padding: 14, marginBottom: 10 },
  title: { fontSize: 16, fontWeight: '700' },
  meta: { color: '#667085', marginTop: 2, fontSize: 13 },
  body: { marginTop: 8, fontSize: 14 },
  row: { flexDirection: 'row', gap: 10, marginTop: 12 },
  btn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  uphold: { backgroundColor: '#B42318' },
  dismiss: { backgroundColor: '#F2F4F7' },
  btnText: { color: '#fff', fontWeight: '600' },
  empty: { textAlign: 'center', color: '#667085', marginTop: 40 },
});
