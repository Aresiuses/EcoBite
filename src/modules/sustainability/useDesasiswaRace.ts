// The Desasiswa ranking for the student Feed: used by the slim row on top and the full card below the food.
// Same `desasiswa_leaderboard` view and "per resident" ranking as DesasiswaLeaderboard, loaded once for both.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { DesasiswaRow } from './types';

export interface DesasiswaRace {
    loading: boolean;
    ranked: DesasiswaRow[]; // best first; empty when nobody has rescued anything yet
}

export function useDesasiswaRace(refreshKey = 0): DesasiswaRace {
    const [rows, setRows] = useState<DesasiswaRow[] | null>(null);

    const load = useCallback(async () => {
        const { data, error } = await supabase.from('desasiswa_leaderboard').select('*');
        if (error) {
            console.warn('[sustainability] teaser load failed:', error.message);
            setRows([]);
            return;
        }
        setRows(
            ((data ?? []) as DesasiswaRow[]).map((r) => ({
                ...r,
                residents: Number(r.residents),
                active_students: Number(r.active_students),
                meals_rescued: Number(r.meals_rescued),
                co2_saved_kg: Number(r.co2_saved_kg),
                co2_per_resident_kg: Number(r.co2_per_resident_kg),
            }))
        );
    }, []);

    useEffect(() => {
        load();
    }, [load, refreshKey]);

    const ranked = useMemo(() => {
        const sorted = [...(rows ?? [])].sort((a, b) => b.co2_per_resident_kg - a.co2_per_resident_kg);
        return sorted.every((r) => r.co2_saved_kg === 0) ? [] : sorted;
    }, [rows]);

    return { loading: rows === null, ranked };
}

/** Small per-resident gaps read better in grams. */
export function gramsPerResident(kg: number): string {
    const g = Math.max(0, kg) * 1000;
    return g >= 1000 ? `${(g / 1000).toFixed(2)} kg` : `${g < 10 ? g.toFixed(1) : Math.round(g)} g`;
}
