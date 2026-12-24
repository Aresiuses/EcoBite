import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { FeedListing } from '../types';
import { formatPrice, openDirections } from '../utils';
import { Button, Card, Notice, S, StallName, Tag, TagRow, TimeStrip, t } from '../../../ui';

interface Props {
    listing: FeedListing;
    rating?: number | null;   // the stall's average; null = nobody has rated it yet
    conflicts: string[];      // allergens that clash with the student's allergies
    reserving: boolean;
    unavailable?: boolean;    // reserving is blocked right now; pressing the button explains why
    onReserve: () => void;
}

export default function ListingCard({ listing, rating, conflicts, reserving, unavailable, onReserve }: Props) {
    const isFree = listing.discounted_price <= 0;
    const left = listing.remaining_portions;
    const tags = [
        ...(listing.dietary_tags ?? []),
        ...(listing.vendors?.halal_certified && !(listing.dietary_tags ?? []).includes('Halal') ? ['Halal'] : []),
    ];

    return (
        <Card>
            <View style={styles.top}>
                <Text style={[t.title, { flex: 1 }]}>{listing.item_name}</Text>
                <Text style={t.price}>{formatPrice(listing.discounted_price)}</Text>
            </View>

            <View style={styles.stall}>
                <View style={{ flex: 1 }}>
                    <StallName name={listing.vendors?.stall_name ?? 'Campus vendor'} rating={rating} />
                    <Text style={t.body}>{listing.vendors?.campus_hub ?? '—'}</Text>
                </View>
                <Button kind="quiet" icon="location-outline" label="Directions" onPress={() => openDirections(listing.vendors?.campus_hub)} />
            </View>

            <TimeStrip from={listing.created_at} until={listing.expires_at} note={`${left} ${left === 1 ? 'portion' : 'portions'} left`} />

            {tags.length > 0 || (listing.allergens ?? []).length > 0 ? (
                <TagRow style={{ marginTop: S.md }}>
                    {tags.map((tag) => <Tag key={`d-${tag}`} label={tag} tone="good" />)}
                    {(listing.allergens ?? []).map((a) => <Tag key={`a-${a}`} label={`Contains ${a}`} />)}
                </TagRow>
            ) : null}

            <View style={{ marginTop: S.lg }}>
                {conflicts.length > 0 ? (
                    <Notice icon="warning-outline" tone="danger" title={`Contains ${conflicts.join(', ')}, which is on your allergy list.`} />
                ) : null}
                <Button
                    label={left <= 0 ? 'Sold out' : isFree ? 'Claim 1 portion' : 'Reserve 1 portion'}
                    kind={conflicts.length > 0 ? 'danger' : 'main'}
                    unavailable={unavailable && left > 0}
                    onPress={onReserve}
                    loading={reserving}
                    disabled={left <= 0}
                />
            </View>
        </Card>
    );
}

const styles = StyleSheet.create({
    top: { flexDirection: 'row', alignItems: 'flex-start', gap: S.md },
    stall: { flexDirection: 'row', alignItems: 'center', gap: S.sm, marginTop: S.xs, marginBottom: S.md },
});
