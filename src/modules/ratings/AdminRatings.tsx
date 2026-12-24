// Admin > Stalls > Ratings: every stall, lowest average first. Opening one shows its ratings and comments.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { supabase } from '../../lib/supabase';
import { AdminScroll, Button, C, LoadFailed, LoadingCards, NothingHere, Section, Stars, Table, t } from '../../ui';
import ReviewList from './ReviewList';
import { StallRating, StallReviews } from './types';

export default function AdminRatings() {
    const [stalls, setStalls] = useState<StallRating[] | null>(null);
    const [failed, setFailed] = useState<string | null>(null);
    const [refreshing, setRefreshing] = useState(false);
    const [opening, setOpening] = useState<string | null>(null);
    const [open, setOpen] = useState<{ stall: StallRating; reviews: StallReviews } | null>(null);

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc('admin_stall_ratings');
        setFailed(error?.message ?? null);
        if (!error) setStalls((data ?? []) as StallRating[]);
    }, []);

    useEffect(() => { load(); }, [load]);

    async function show(stall: StallRating) {
        setOpening(stall.vendor_id);
        const { data, error } = await supabase.rpc('admin_stall_reviews', { p_vendor_id: stall.vendor_id });
        setOpening(null);
        if (error) {
            Alert.alert('Could not load the ratings', error.message);
            return;
        }
        setOpen({ stall, reviews: data as StallReviews });
    }

    if (!stalls && !failed) return <AdminScroll><LoadingCards count={2} /></AdminScroll>;

    if (open) {
        return (
            <AdminScroll key="one">
                <View style={{ alignItems: 'flex-start' }}><Button kind="quiet" icon="arrow-back" label="All stalls" onPress={() => setOpen(null)} /></View>
                <View style={{ maxWidth: 640 }}>
                    <Section title={open.stall.stall_name}><ReviewList data={open.reviews} /></Section>
                </View>
            </AdminScroll>
        );
    }

    return (
        <AdminScroll key="all" refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }}>
            <Section title="Stall ratings" count={failed ? undefined : stalls?.length}>
                {failed ? <LoadFailed what="the ratings" error={failed} /> : stalls?.length === 0 ? <NothingHere>There are no stalls yet.</NothingHere> : (
                    <Table
                        columns={[{ label: 'Stall', flex: 4 }, { label: 'Average', flex: 3 }, { label: 'Ratings', flex: 2, showLabel: true }, { label: '', width: 150, end: true }]}
                        rows={(stalls ?? []).map((st) => ({
                            key: st.vendor_id,
                            cells: [
                                <View>
                                    <Text style={t.strong}>{st.stall_name}</Text>
                                    {st.campus_hub ? <Text style={[t.small, { color: C.inkSoft }]}>{st.campus_hub}</Text> : null}
                                </View>,
                                st.average === null ? <Text style={[t.body, { color: C.inkSoft }]}>No ratings yet</Text> : (
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                        <Text style={t.button}>{Number(st.average).toFixed(1)}</Text>
                                        <Stars value={Math.round(Number(st.average))} />
                                    </View>
                                ),
                                <Text style={t.body}>{st.ratings}</Text>,
                                st.ratings > 0 ? <Button kind="outline" label="See ratings" loading={opening === st.vendor_id} disabled={opening !== null} onPress={() => show(st)} /> : null,
                            ],
                        }))}
                    />
                )}
            </Section>
        </AdminScroll>
    );
}
