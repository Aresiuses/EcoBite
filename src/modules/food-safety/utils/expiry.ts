// UC-FS01: time-to-discard helpers
import { supabase } from '../../../lib/supabase';

export const isExpired = (expiresAt: string | Date, now: Date = new Date()) =>
  new Date(expiresAt).getTime() <= now.getTime();

/** "12m left", "1h 05m left", or "Expired" */
export function formatTimeLeft(expiresAt: string | Date, now: Date = new Date()): string {
  const ms = new Date(expiresAt).getTime() - now.getTime();
  if (ms <= 0) return 'Expired';
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${mins}m left`;
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m left`;
}

/** Marks overdue listings as 'expired' in the database (safe to call repeatedly). */
export async function markExpiredListings(): Promise<number> {
  const { data, error } = await supabase.rpc('expire_listings');
  if (error) {
    console.warn('expire_listings failed:', error.message);
    return 0;
  }
  return (data as number) ?? 0;
}
