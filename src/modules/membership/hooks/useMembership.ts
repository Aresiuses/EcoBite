import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { MyMembership, PayForwardStatus, PlanPrice } from '../types';

/** The signed-in student's subscription status (my_membership RPC). */
export function useMembership(refreshKey = 0) {
    const [membership, setMembership] = useState<MyMembership | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const reload = useCallback(async () => {
        const { data, error: e } = await supabase.rpc('my_membership');
        if (e) {
            console.warn('[membership] my_membership failed:', e.message);
            setError(e.message);
        } else {
            setError(null);
            setMembership(data as MyMembership);
        }
        setLoading(false);
    }, []);

    useEffect(() => {
        reload();
    }, [reload, refreshKey]);

    return { membership, loading, error, reload };
}

/** Pool balance, Pay Forward Day and this month's totals (payforward_status RPC). */
export function usePayForwardStatus(refreshKey = 0) {
    const [status, setStatus] = useState<PayForwardStatus | null>(null);

    const reload = useCallback(async () => {
        const { data, error } = await supabase.rpc('payforward_status');
        if (error) {
            console.warn('[membership] payforward_status failed:', error.message);
            return;
        }
        const s = data as PayForwardStatus;
        setStatus({
            ...s,
            balance: Number(s.balance),
            donated_this_month: Number(s.donated_this_month),
            my_total_donated: Number(s.my_total_donated),
        });
    }, []);

    useEffect(() => {
        reload();
    }, [reload, refreshKey]);

    return { status, reload };
}

/** Plan prices after festival discounts (current_plan_prices RPC). */
export function usePlanPrices(refreshKey = 0) {
    const [prices, setPrices] = useState<PlanPrice[]>([]);

    const reload = useCallback(async () => {
        const { data, error } = await supabase.rpc('current_plan_prices');
        if (error) {
            console.warn('[membership] current_plan_prices failed:', error.message);
            return;
        }
        setPrices(
            ((data ?? []) as PlanPrice[]).map((p) => ({
                ...p,
                base_price: Number(p.base_price),
                price: Number(p.price),
                discount_percent: Number(p.discount_percent),
            }))
        );
    }, []);

    useEffect(() => {
        reload();
    }, [reload, refreshKey]);

    return { prices, reload };
}
