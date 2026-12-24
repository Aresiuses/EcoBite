// v1.1 (supervisor feedback #3): graduated demerit points.
// Shows a stall its current demerit points, how close it is to suspension, and why it is
// suspended (if it is). Renders nothing for a stall with a clean record.
// Data comes from the vendor_demerit_status() RPC (supabase/migrations/food_safety_demerits.sql).
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { C, Card, PlainBar, S, t } from '../../../ui';
import AppealBox from './AppealBox';

export interface DemeritStatus {
  vendor_id: string;
  stall_name: string;
  active_points: number;
  warning_at: number;
  suspend_at: number;
  window_days: number;
  is_suspended: boolean;
  suspension_reason: string | null;
  recent: { points: number; issue_type: string | null; created_at: string; expires_at: string }[];
}

export const ISSUE_LABEL: Record<string, string> = {
  spoiled: 'Spoiled food',
  undercooked: 'Undercooked',
  foreign_object: 'Foreign object',
  wrong_item: 'Not as listed',
  other: 'Other issue',
};

/** Loads the signed-in stall's demerit status. */
export function useDemeritStatus(refreshKey = 0) {
  const [status, setStatus] = useState<DemeritStatus | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('vendor_demerit_status');
    if (error) {
      console.warn('[food-safety] demerit status failed:', error.message);
      return;
    }
    setStatus((data as DemeritStatus) ?? null);
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  // While the stall is closed, notice by itself when an admin reopens it
  const closed = !!status?.is_suspended;
  useEffect(() => {
    if (!closed) return;
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [closed, load]);

  return { status, reload: load };
}

export default function DemeritStatusCard({ status }: { status: DemeritStatus | null }) {
  if (!status) return null;
  const { active_points: pts, warning_at, suspend_at, is_suspended, suspension_reason } = status;
  if (pts <= 0 && !is_suspended) return null;

  const warned = pts >= warning_at;
  const color = is_suspended ? C.cili : warned ? C.kunyitText : C.ink;
  const background = is_suspended ? C.ciliTint : warned ? C.kunyitTint : C.card;

  let title: string;
  let body: string;
  if (is_suspended && suspension_reason === 'demerits') {
    title = 'Stall suspended: demerit limit reached';
    body = `Upheld complaints reached ${pts} of ${suspend_at} points. You can't publish until an admin reinstates your stall. You can appeal below.`;
  } else if (is_suspended) {
    title = 'Stall on hold pending review';
    body = 'Several students reported a problem. Publishing is paused until an admin reviews the reports. You can explain your side below.';
  } else if (pts >= warning_at) {
    title = `Warning: ${pts} of ${suspend_at} demerit points`;
    body = `${suspend_at - pts} more point${suspend_at - pts === 1 ? '' : 's'} will suspend your stall. Points expire after ${status.window_days} days.`;
  } else {
    title = `${pts} of ${suspend_at} demerit points`;
    body = `From upheld food-quality complaints. Points expire after ${status.window_days} days.`;
  }

  return (
    <>
      <Card style={{ backgroundColor: background }}>
        <View style={s.head}>
          <Ionicons name={is_suspended ? 'ban' : 'warning-outline'} size={24} color={color} />
          <Text style={[t.title, { flex: 1, color }]} accessibilityRole="header">{title}</Text>
        </View>
        <Text style={t.body}>{body}</Text>

        <View style={s.bar}>
          <PlainBar share={pts / Math.max(1, suspend_at)} tone={is_suspended ? 'danger' : 'warning'} />
          <View style={[s.marker, { left: `${(warning_at / Math.max(1, suspend_at)) * 100}%` }]} aria-hidden />
        </View>
        <Text style={t.small}>{pts} of {suspend_at} points. Warning at {warning_at}, suspended at {suspend_at}.</Text>

        {status.recent.length > 0 ? (
          <View style={s.recent}>
            {status.recent.slice(0, 3).map((d, i) => (
              <View key={i} style={s.item}>
                <Text style={[t.strong, s.points]}>+{d.points}</Text>
                <Text style={[t.body, { flex: 1 }]}>{ISSUE_LABEL[d.issue_type ?? 'other'] ?? d.issue_type}</Text>
                <Text style={t.small}>expires {new Date(d.expires_at).toLocaleDateString([], { day: 'numeric', month: 'short' })}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </Card>
      {is_suspended ? <AppealBox kind="vendor" /> : null}
    </>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', gap: S.sm, marginBottom: S.xs },
  bar: { marginTop: S.md, marginBottom: S.xs },
  marker: { position: 'absolute', top: -3, bottom: -3, width: 2, marginLeft: -1, backgroundColor: C.ink },
  recent: { marginTop: S.md, gap: S.xs },
  item: { flexDirection: 'row', alignItems: 'baseline', gap: S.sm },
  points: { width: 28 },
});
