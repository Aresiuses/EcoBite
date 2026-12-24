// The average, then each rating with its comment. Used by the vendor (no names) and the admin (with names).
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { C, Card, RatingSummary, S, Stars, t } from '../../ui';
import { StallReviews } from './types';

const day = (iso: string) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

export default function ReviewList({ data }: { data: StallReviews }) {
    if (data.average === null || data.ratings === 0) {
        return <Card><Text style={t.body}>No ratings yet. Students can rate a meal after they collect it.</Text></Card>;
    }
    return (
        <>
            <Card><RatingSummary average={Number(data.average)} ratings={data.ratings} stars={data.stars} /></Card>
            <Text style={s.heading} accessibilityRole="header">Newest ratings</Text>
            <Card style={{ paddingVertical: S.xs }}>
                {data.reviews.map((r, i) => (
                    <View key={`${r.at}-${i}`} style={[s.review, i > 0 && s.line]}>
                        <Stars value={r.rating} />
                        <Text style={t.strong}>{r.item_name}</Text>
                        {r.comment ? <Text style={t.body}>{r.comment}</Text> : null}
                        <Text style={[t.small, { color: C.inkSoft }]}>{r.student ? `${r.student}, ` : ''}{day(r.at)}</Text>
                    </View>
                ))}
            </Card>
            {data.ratings > data.reviews.length ? <Text style={[t.small, { color: C.inkSoft }]}>Showing the newest {data.reviews.length} of {data.ratings}.</Text> : null}
        </>
    );
}

const s = StyleSheet.create({
    heading: { ...t.title, marginTop: S.md, marginBottom: S.sm },
    review: { gap: 2, paddingVertical: S.md },
    line: { borderTopWidth: 1, borderTopColor: C.line },
});
