// v1.1 (supervisor feedback #3): graduated demerit points.
// Shows a stall its current demerit points, how close it is to suspension, and why it is
// suspended (if it is). Renders nothing for a stall with a clean record.
// Data comes from the vendor_demerit_status() RPC (supabase/migrations/food_safety_demerits.sql).
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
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

  const tone = is_suspended ? 'bad' : pts >= warning_at ? 'warn' : 'info';
  const palette = PALETTE[tone];
  const progress = Math.min(1, pts / Math.max(1, suspend_at));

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
    <View style={[s.card, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <View style={s.row}>
        <Ionicons name={is_suspended ? 'ban' : 'warning'} size={18} color={palette.fg} />
        <Text style={[s.title, { color: palette.fg }]}>{title}</Text>
      </View>
      <Text style={s.body}>{body}</Text>

      <View style={s.track}>
        <View style={[s.fill, { width: `${progress * 100}%`, backgroundColor: palette.fg }]} />
        <View style={[s.marker, { left: `${(warning_at / suspend_at) * 100}%` }]} />
      </View>

      {status.recent.slice(0, 3).map((d, i) => (
        <Text key={i} style={s.item}>
          +{d.points} · {ISSUE_LABEL[d.issue_type ?? 'other'] ?? d.issue_type} · expires{' '}
          {new Date(d.expires_at).toLocaleDateString([], { day: 'numeric', month: 'short' })}
        </Text>
      ))}
    </View>
    {is_suspended ? <AppealBox kind="vendor" /> : null}
    </>
  );
}

const PALETTE = {
  info: { bg: '#eff6ff', border: '#bfdbfe', fg: '#1d4ed8' },
  warn: { bg: '#fffbeb', border: '#fde68a', fg: '#b45309' },
  bad: { bg: '#fef2f2', border: '#fecaca', fg: '#dc2626' },
};

const s = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 12, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 14, fontWeight: '800', flex: 1 },
  body: { fontSize: 12, color: '#334155', lineHeight: 17 },
  track: { height: 6, borderRadius: 3, backgroundColor: '#e2e8f0', overflow: 'hidden', marginTop: 2 },
  fill: { height: 6, borderRadius: 3 },
  marker: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: '#0f172a', opacity: 0.35 },
  item: { fontSize: 11, color: '#475569' },
});
