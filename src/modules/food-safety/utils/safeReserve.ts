// Safety-gated reservation: suspension + expiry + allergen (block) + dietary (warn), then the shared RPC.
// Module 1 should call safeReserve() instead of calling the RPC directly.
import { supabase } from '../../../lib/supabase';
import { findAllergenConflicts, findDietaryMismatches } from './allergens';
import { isExpired } from './expiry';

export type SafeReserveResult =
  | { ok: true; data: any }
  | { ok: false; reason: 'expired' | 'suspended' | 'error'; message: string }
  | { ok: false; reason: 'allergen'; conflicts: string[]; message: string }
  | { ok: false; reason: 'dietary'; mismatches: string[]; message: string };

/**
 * Allergen conflicts are BLOCKED. Dietary mismatches (e.g. Halal) return reason 'dietary':
 * show a warning, and if the student confirms call again with { acknowledgeDietary: true }.
 */
export async function safeReserve(
  listingId: string,
  studentId: string,
  portions = 1,
  opts: { acknowledgeDietary?: boolean } = {},
): Promise<SafeReserveResult> {
  const [{ data: listing, error: lErr }, { data: profile, error: pErr }] = await Promise.all([
    supabase
      .from('listings')
      .select('id, status, expires_at, allergens, dietary_tags, vendors(is_suspended)')
      .eq('id', listingId)
      .single(),
    supabase.from('profiles').select('allergies, dietary_prefs').eq('id', studentId).single(),
  ]);

  if (lErr || pErr || !listing) {
    return { ok: false, reason: 'error', message: 'Could not load this listing. Please try again.' };
  }

  const vendor: any = Array.isArray((listing as any).vendors) ? (listing as any).vendors[0] : (listing as any).vendors;
  if (vendor?.is_suspended) {
    return { ok: false, reason: 'suspended', message: 'This stall is temporarily suspended.' };
  }
  if (listing.status !== 'active' || isExpired(listing.expires_at)) {
    return { ok: false, reason: 'expired', message: 'This listing has expired and can no longer be reserved.' };
  }

  const conflicts = findAllergenConflicts(listing.allergens, profile?.allergies);
  if (conflicts.length) {
    return { ok: false, reason: 'allergen', conflicts, message: `Contains ${conflicts.join(', ')}, which is in your allergy list.` };
  }

  if (!opts.acknowledgeDietary) {
    const mismatches = findDietaryMismatches(listing.dietary_tags, profile?.dietary_prefs);
    if (mismatches.length) {
      return { ok: false, reason: 'dietary', mismatches, message: `This meal isn’t tagged ${mismatches.join(', ')}.` };
    }
  }

  const { data, error } = await supabase.rpc('reserve_surplus_food', {
    p_listing_id: listingId,
    p_student_id: studentId,
    p_portions: portions,
  });
  if (error) return { ok: false, reason: 'error', message: error.message };
  return { ok: true, data };
}
