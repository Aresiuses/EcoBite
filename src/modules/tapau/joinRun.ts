// Same safety checks as Module 4's safeReserve(), then join_tapau reserves the meal inside the run
// in one database transaction (so nobody ends up with a meal but no place in the run, or the reverse).
import { supabase } from '../../lib/supabase';
import { findAllergenConflicts, findDietaryMismatches } from '../food-safety';
import { TapauRun } from './types';

export type JoinResult =
    | { ok: true }
    | { ok: false; reason: 'allergen' | 'dietary'; items: string[] }
    | { ok: false; reason: 'error'; message: string };

export async function joinRun(run: TapauRun, studentId: string, acknowledgeDietary = false): Promise<JoinResult> {
    const [{ data: listing, error: lErr }, { data: profile, error: pErr }] = await Promise.all([
        supabase.from('listings').select('allergens, dietary_tags').eq('id', run.listing_id).single(),
        supabase.from('profiles').select('allergies, dietary_prefs').eq('id', studentId).single(),
    ]);
    if (lErr || pErr || !listing) {
        return { ok: false, reason: 'error', message: 'Could not check this meal. Please try again.' };
    }
    const conflicts = findAllergenConflicts(listing.allergens, profile?.allergies);
    if (conflicts.length) return { ok: false, reason: 'allergen', items: conflicts };
    if (!acknowledgeDietary) {
        const mismatches = findDietaryMismatches(listing.dietary_tags, profile?.dietary_prefs);
        if (mismatches.length) return { ok: false, reason: 'dietary', items: mismatches };
    }
    const { error } = await supabase.rpc('join_tapau', { p_run_id: run.run_id });
    if (error) return { ok: false, reason: 'error', message: error.message };
    return { ok: true };
}
