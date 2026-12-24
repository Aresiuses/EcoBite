// Vendor: what students think of the stall. The database never sends their names here.
import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Notice } from '../../ui';
import VendorPage, { VendorLoading } from '../vendor/components/VendorPage';
import ReviewList from './ReviewList';
import { StallReviews } from './types';

export default function VendorRatings() {
    const [data, setData] = useState<StallReviews | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [refreshing, setRefreshing] = useState(false);

    const load = useCallback(async () => {
        const { data: d, error: e } = await supabase.rpc('my_stall_reviews');
        setError(e?.message ?? null);
        if (!e) setData(d as StallReviews);
    }, []);

    useEffect(() => { load(); }, [load]);

    const onRefresh = async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
    };

    if (!data && !error) return <VendorLoading />;
    return (
        <VendorPage title="Student ratings" sub="Students rate a meal after they collect it. Their names are not shown." refreshing={refreshing} onRefresh={onRefresh}>
            {error ? <Notice icon="cloud-offline-outline" tone="danger" live title="Could not load your ratings" text={`${error}\nTap to try again.`} onPress={load} />
                : data ? <ReviewList data={data} /> : null}
        </VendorPage>
    );
}
