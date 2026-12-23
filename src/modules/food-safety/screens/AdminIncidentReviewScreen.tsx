// UC-FS04 (Admin actor): review open reports, uphold or dismiss.
// Only works for users whose profiles.role = 'admin' (enforced by the database).
// v1.1 (supervisor feedback #3): upholding a report adds graduated demerit points instead of
// suspending the stall straight away. The stall is suspended only at the demerit limit, and
// admins can reinstate it here. Rules live in supabase/migrations/food_safety_demerits.sql.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, FlatList, Pressable, StyleSheet, Alert, RefreshControl } from 'react-native';
import { supabase } from '../../../lib/supabase';

type Report = {
  id: string;
  issue_type: string;
  description: string | null;
  created_at: string;
  vendor_id: string;
  vendors: any;
  listings: any;
};

type StallDemerits = {
  vendor_id: string;
  stall_name: string;
  campus_hub: string | null;
  active_points: number;
  is_suspended: boolean;
  suspension_reason: string | null;
  suspended_at: string | null;
};

type ReviewResult = {
  decision: 'upheld' | 'dismissed';
  points_added: number;
  active_points: number;
  warning_at: number;
  suspend_at: number;
  is_suspended: boolean;
  suspension_reason: string | null;
  open_reports_left: number;
};

// Mirrors demerit_points_for() in food_safety_demerits.sql (preview only; the database decides).
const DEMERIT_POINTS: Record<string, number> = {
  foreign_object: 3,
  spoiled: 3,
  undercooked: 2,
  wrong_item: 1,
  other: 1,
};
const SUSPEND_AT = 6; // preview only; the real limit comes back from the database

interface Props {
  /** v1.3 Admin Panel: food reports and stall demerits are separate pages. */
  show: 'reports' | 'stalls';
}

export default function AdminIncidentReviewScreen({ show }: Props) {
  const [reports, setReports] = useState<Report[]>([]);
  const [stalls, setStalls] = useState<StallDemerits[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [reportsRes, stallsRes] = await Promise.all([
      supabase
        .from('quality_reports')
        .select('id, issue_type, description, created_at, vendor_id, vendors(stall_name), listings(item_name)')
        .eq('status', 'open')
        .order('created_at', { ascending: false }),
      supabase.rpc('admin_vendor_demerits'),
    ]);
    if (reportsRes.error) Alert.alert('Couldn’t load reports', reportsRes.error.message);
    if (stallsRes.error) console.warn('[food-safety] demerit overview failed:', stallsRes.error.message);
    setReports((reportsRes.data as any) ?? []);
    setStalls(((stallsRes.data as StallDemerits[]) ?? []).map((r) => ({ ...r, active_points: Number(r.active_points) })));
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const pointsByVendor = useMemo(() => {
    const m: Record<string, number> = {};
    stalls.forEach((s) => { m[s.vendor_id] = s.active_points; });
    return m;
  }, [stalls]);

  const review = async (report: Report, decision: 'upheld' | 'dismissed') => {
    setBusyId(report.id);
    const { data, error } = await supabase.rpc('admin_review_report', {
      p_report_id: report.id,
      p_decision: decision,
      p_note: null,
    });
    setBusyId(null);
    if (error) return Alert.alert('Couldn’t save decision', error.message);

    const r = data as ReviewResult | null;
    if (r) {
      const stall = vendorName(report.vendors);
      if (r.decision === 'upheld') {
        const msg = r.is_suspended
          ? `${stall} now has ${r.active_points}/${r.suspend_at} demerit points and has been SUSPENDED.`
          : r.active_points >= r.warning_at
            ? `+${r.points_added} points. ${stall} is at ${r.active_points}/${r.suspend_at} and has been warned.`
            : `+${r.points_added} points. ${stall} is at ${r.active_points}/${r.suspend_at}.`;
        Alert.alert('Report upheld', msg);
      } else if (!r.is_suspended && r.open_reports_left === 0) {
        Alert.alert('Report dismissed', `${stall} has no open reports left and can publish normally.`);
      }
    }
    load();
  };

  const confirmUphold = (report: Report) => {
    const add = DEMERIT_POINTS[report.issue_type] ?? 1;
    const now = pointsByVendor[report.vendor_id] ?? 0;
    const after = now + add;
    Alert.alert(
      'Uphold this report?',
      `${vendorName(report.vendors)} gets +${add} demerit point${add === 1 ? '' : 's'} (${now} → ${after} of ${SUSPEND_AT}).` +
        (after >= SUSPEND_AT ? '\n\nThis reaches the limit and will suspend the stall.' : ''),
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Uphold', style: 'destructive', onPress: () => review(report, 'upheld') },
      ],
    );
  };

  const confirmReinstate = (stall: StallDemerits) => {
    Alert.alert(
      'Reinstate stall?',
      `${stall.stall_name} can publish again and its demerit points restart from 0.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reinstate',
          onPress: async () => {
            setBusyId(stall.vendor_id);
            const { error } = await supabase.rpc('admin_reinstate_vendor', { p_vendor_id: stall.vendor_id });
            setBusyId(null);
            if (error) return Alert.alert('Couldn’t reinstate', error.message);
            load();
          },
        },
      ],
    );
  };

  const itemName = (l: any) => (Array.isArray(l) ? l[0] : l)?.item_name ?? 'Unknown item';

  return (
    <FlatList
      data={show === 'reports' ? reports : []}
      keyExtractor={(r) => r.id}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      contentContainerStyle={{ padding: 16 }}
      ListHeaderComponent={
        show === 'stalls' && stalls.length > 0 ? (
          <View style={{ marginBottom: 16 }}>
            <Text style={s.section}>Stall demerits</Text>
            {stalls.map((st) => (
              <View key={st.vendor_id} style={[s.stall, st.is_suspended && s.stallSuspended]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.title}>{st.stall_name}</Text>
                  <Text style={s.meta}>
                    {st.active_points}/{SUSPEND_AT} pts
                    {st.is_suspended
                      ? st.suspension_reason === 'demerits' ? ' · suspended (demerit limit)' : ' · on hold (pending review)'
                      : ''}
                  </Text>
                  <View style={s.track}>
                    <View
                      style={[
                        s.fill,
                        { width: `${Math.min(1, st.active_points / SUSPEND_AT) * 100}%` },
                        st.is_suspended && { backgroundColor: '#B42318' },
                      ]}
                    />
                  </View>
                </View>
                {st.is_suspended && (
                  <Pressable
                    style={[s.reinstate, busyId === st.vendor_id && { opacity: 0.6 }]}
                    disabled={busyId === st.vendor_id}
                    onPress={() => confirmReinstate(st)}
                  >
                    <Text style={s.reinstateText}>Reinstate</Text>
                  </Pressable>
                )}
              </View>
            ))}
          </View>
        ) : undefined
      }
      ListEmptyComponent={loading ? undefined : (
        show === 'reports' ? <Text style={s.empty}>No food reports are waiting.</Text>
          : stalls.length === 0 ? <Text style={s.empty}>No stall has demerits or is suspended.</Text> : undefined
      )}
      renderItem={({ item }) => {
        const add = DEMERIT_POINTS[item.issue_type] ?? 1;
        const now = pointsByVendor[item.vendor_id] ?? 0;
        const busy = busyId === item.id;
        return (
          <View style={s.card}>
            <Text style={s.title}>{vendorName(item.vendors)}</Text>
            <Text style={s.meta}>{itemName(item.listings)} · {item.issue_type.replace('_', ' ')} · {new Date(item.created_at).toLocaleString()}</Text>
            {!!item.description && <Text style={s.body}>{item.description}</Text>}
            <Text style={s.preview}>
              Uphold adds +{add} pt{add === 1 ? '' : 's'} · stall now at {now}/{SUSPEND_AT}
            </Text>
            <View style={s.row}>
              <Pressable style={[s.btn, s.uphold, busy && { opacity: 0.6 }]} disabled={busy} onPress={() => confirmUphold(item)}>
                <Text style={s.btnText}>Uphold</Text>
              </Pressable>
              <Pressable style={[s.btn, s.dismiss, busy && { opacity: 0.6 }]} disabled={busy} onPress={() => review(item, 'dismissed')}>
                <Text style={[s.btnText, { color: '#344054' }]}>Dismiss</Text>
              </Pressable>
            </View>
          </View>
        );
      }}
    />
  );
}

function vendorName(v: any) {
  const row = Array.isArray(v) ? v[0] : v;
  return row?.stall_name ?? 'Unknown stall';
}

const s = StyleSheet.create({
  section: { fontSize: 13, fontWeight: '800', color: '#475467', marginBottom: 8, letterSpacing: 0.3 },
  stall: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: '#EAECF0', borderRadius: 12, padding: 12, marginBottom: 8 },
  stallSuspended: { borderColor: '#FECDCA', backgroundColor: '#FEF3F2' },
  track: { height: 6, borderRadius: 3, backgroundColor: '#EAECF0', overflow: 'hidden', marginTop: 6 },
  fill: { height: 6, borderRadius: 3, backgroundColor: '#DC6803' },
  reinstate: { backgroundColor: '#16a34a', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10 },
  reinstateText: { color: '#fff', fontWeight: '700' },
  card: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#EAECF0', borderRadius: 12, padding: 14, marginBottom: 10 },
  title: { fontSize: 16, fontWeight: '700' },
  meta: { color: '#667085', marginTop: 2, fontSize: 13 },
  body: { marginTop: 8, fontSize: 14 },
  preview: { marginTop: 8, fontSize: 12, color: '#B54708', fontWeight: '600' },
  row: { flexDirection: 'row', gap: 10, marginTop: 12 },
  btn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  uphold: { backgroundColor: '#B42318' },
  dismiss: { backgroundColor: '#F2F4F7' },
  btnText: { color: '#fff', fontWeight: '600' },
  empty: { textAlign: 'center', color: '#667085', marginTop: 40 },
});
