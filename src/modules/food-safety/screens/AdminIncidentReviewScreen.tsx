// UC-FS04 (Admin actor): review open reports, uphold or dismiss.
// Only works for users whose profiles.role = 'admin' (enforced by the database).
// v1.1 (supervisor feedback #3): upholding a report adds graduated demerit points instead of
// suspending the stall straight away. The stall is suspended only at the demerit limit, and
// admins can reinstate it here. Rules live in supabase/migrations/food_safety_demerits.sql.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Alert } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { when } from '../../tapau/codes';
import { AdminScroll, Button, C, CaseCard, Fact, LoadFailed, LoadingCards, NothingHere, PlainBar, Quote, S, Section, Table, Tag, TagRow, t } from '../../../ui';
import { ISSUE_LABEL } from '../components/DemeritStatusCard';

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
  /** Reloads the counts in the menu. */
  onDecided?: () => void;
}

export default function AdminIncidentReviewScreen({ show, onDecided }: Props) {
  const [reports, setReports] = useState<Report[]>([]);
  const [stalls, setStalls] = useState<StallDemerits[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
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
    setFailed((show === 'reports' ? reportsRes : stallsRes).error?.message ?? null);
    setLoading(false);
    setLoaded(true);
  }, [show]);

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
    onDecided?.();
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

  const confirmDismiss = (report: Report) => {
    const onHold = stalls.some((st) => st.vendor_id === report.vendor_id && st.is_suspended && st.suspension_reason !== 'demerits');
    Alert.alert(
      'Dismiss this report?',
      `${vendorName(report.vendors)} gets no demerit points. You can't review this report again.` +
        (onHold ? '\n\nThe stall is on hold. This may let it publish again.' : ''),
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Dismiss', style: 'destructive', onPress: () => review(report, 'dismissed') },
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

  const reportCase = (item: Report) => {
    const add = DEMERIT_POINTS[item.issue_type] ?? 1;
    const now = pointsByVendor[item.vendor_id] ?? 0;
    const busy = busyId === item.id;
    return (
      <CaseCard
        key={item.id} title={vendorName(item.vendors)}
        decision={(
          <>
            <Text style={t.strong}>Uphold adds +{add} pt{add === 1 ? '' : 's'}</Text>
            <Text style={t.body}>Stall now at {now}/{SUSPEND_AT}</Text>
            <View style={{ marginBottom: S.sm }}><PlainBar share={now / SUSPEND_AT} tone={now >= SUSPEND_AT ? 'danger' : 'warning'} /></View>
            <Button kind="danger" icon="alert-circle-outline" label="Uphold" disabled={busy} onPress={() => confirmUphold(item)} />
            <Button kind="outline" label="Dismiss" disabled={busy} onPress={() => confirmDismiss(item)} />
          </>
        )}
      >
        <Fact label="Food">{itemName(item.listings)}</Fact>
        <Fact label="Problem">{ISSUE_LABEL[item.issue_type] ?? item.issue_type.replace('_', ' ')}</Fact>
        <Fact label="Reported">{when(item.created_at)}</Fact>
        {item.description ? <Quote from="The student wrote">{item.description}</Quote>
          : <Text style={[t.body, { color: C.inkSoft, marginTop: S.md }]}>The student did not write a description.</Text>}
      </CaseCard>
    );
  };

  const stallTable = () => (
    <Table
      columns={[{ label: 'Stall', flex: 4 }, { label: 'Demerit points', flex: 3 }, { label: 'Status', flex: 4 }, { label: '', width: 140, end: true }]}
      rows={stalls.map((st) => ({
        key: st.vendor_id,
        cells: [
          <View>
            <Text style={t.strong}>{st.stall_name}</Text>
            {st.campus_hub ? <Text style={[t.small, { color: C.inkSoft }]}>{st.campus_hub}</Text> : null}
          </View>,
          <View style={{ gap: S.xs }}>
            <Text style={t.body}>{st.active_points}/{SUSPEND_AT} pts</Text>
            <PlainBar share={st.active_points / SUSPEND_AT} tone={st.is_suspended ? 'danger' : 'warning'} />
          </View>,
          <TagRow>
            {st.is_suspended
              ? <Tag tone="danger" icon="ban" label={st.suspension_reason === 'demerits' ? 'Suspended (demerit limit)' : 'On hold (pending review)'} />
              : <Tag label="Can publish" />}
          </TagRow>,
          st.is_suspended ? <Button label="Reinstate" disabled={busyId === st.vendor_id} onPress={() => confirmReinstate(st)} /> : null,
        ],
      }))}
    />
  );

  if (!loaded) return <AdminScroll><LoadingCards count={2} /></AdminScroll>;
  return (
    <AdminScroll refreshing={loading} onRefresh={load}>
      {show === 'reports' ? (
        <Section title="Waiting for a decision" count={failed ? undefined : reports.length}>
          {failed ? <LoadFailed what="the reports" error={failed} />
            : reports.length === 0 ? <NothingHere>No food reports are waiting.</NothingHere> : null}
          {reports.map(reportCase)}
        </Section>
      ) : (
        <Section title="Stall demerits" count={failed ? undefined : stalls.length}>
          {failed ? <LoadFailed what="the stalls" error={failed} />
            : stalls.length === 0 ? <NothingHere>No stall has demerits or is suspended.</NothingHere> : stallTable()}
        </Section>
      )}
    </AdminScroll>
  );
}

function vendorName(v: any) {
  const row = Array.isArray(v) ? v[0] : v;
  return row?.stall_name ?? 'Unknown stall';
}
