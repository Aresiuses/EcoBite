// The average rating of every stall, for the student Feed.
import { useCallback, useState } from 'react';
import { supabase } from '../../lib/supabase';

export function useStallRatings() {
    const [ratings, setRatings] = useState<Record<string, number> | null>(null);

    const refreshRatings = useCallback(async () => {
        const { data, error } = await supabase.rpc('stall_ratings');
        if (error) {
            console.warn('[ratings] stall ratings failed:', error.message); // the Feed still works without them
            return;
        }
        setRatings(Object.fromEntries(((data ?? []) as { vendor_id: string; average: number }[]).map((r) => [r.vendor_id, Number(r.average)])));
    }, []);

    /** undefined: not loaded. null: nobody has rated this stall yet. */
    const ratingOf = (vendorId: string | null | undefined) => (ratings && vendorId ? ratings[vendorId] ?? null : undefined);

    return { ratingOf, refreshRatings };
}
