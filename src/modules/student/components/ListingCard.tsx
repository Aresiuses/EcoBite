import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { COLORS } from '../constants';
import { FeedListing } from '../types';
import { formatDeadline, formatPrice, minutesLeft, openDirections } from '../utils';

interface Props {
    listing: FeedListing;
    conflicts: string[];      // allergens that clash with the student's allergies
    reserving: boolean;
    onReserve: () => void;
}

export default function ListingCard({ listing, conflicts, reserving, onReserve }: Props) {
    const mins = minutesLeft(listing.expires_at);
    const isFree = listing.discounted_price <= 0;
    const urgent = mins <= 15;
    const tags = [
        ...(listing.dietary_tags ?? []),
        ...(listing.vendors?.halal_certified && !(listing.dietary_tags ?? []).includes('Halal') ? ['Halal'] : []),
    ];

    return (
        <View style={styles.card}>
            <View style={styles.headerRow}>
                <View style={{ flex: 1 }}>
                    <Text style={styles.item}>{listing.item_name}</Text>
                    <Text style={styles.vendor}>
                        {listing.vendors?.stall_name ?? 'Campus vendor'} · {listing.vendors?.campus_hub ?? '—'}
                    </Text>
                </View>
                <View style={[styles.priceBadge, isFree && styles.freeBadge]}>
                    <Text style={[styles.priceText, isFree && styles.freeText]}>{formatPrice(listing.discounted_price)}</Text>
                </View>
            </View>

            <View style={styles.metaRow}>
                <Text style={styles.meta}>🍱 {listing.remaining_portions} left</Text>
                <Text style={[styles.meta, urgent && { color: COLORS.red, fontWeight: '700' }]}>
                    ⏰ Collect before {formatDeadline(listing.expires_at)} ({mins} min)
                </Text>
            </View>

            {tags.length > 0 || (listing.allergens ?? []).length > 0 ? (
                <View style={styles.tagRow}>
                    {tags.map((t) => (
                        <Text key={`d-${t}`} style={styles.tag}>{t}</Text>
                    ))}
                    {(listing.allergens ?? []).map((a) => (
                        <Text key={`a-${a}`} style={[styles.tag, styles.allergenTag]}>Contains {a}</Text>
                    ))}
                </View>
            ) : null}

            {conflicts.length > 0 ? (
                <View style={styles.warning}>
                    <Text style={styles.warningText}>
                        ⚠️ Contains {conflicts.join(', ')}, which is on your allergy list.
                    </Text>
                </View>
            ) : null}

            <View style={styles.actionRow}>
                <TouchableOpacity
                    style={styles.directionsBtn}
                    onPress={() => openDirections(listing.vendors?.campus_hub)}
                >
                    <Text style={styles.directionsText}>📍 Directions</Text>
                </TouchableOpacity>
                <TouchableOpacity
                    style={[styles.reserveBtn, conflicts.length > 0 && styles.reserveBtnWarn]}
                    onPress={onReserve}
                    disabled={reserving || listing.remaining_portions <= 0}
                >
                    {reserving ? (
                        <ActivityIndicator color="#fff" />
                    ) : (
                        <Text style={styles.reserveText}>
                            {listing.remaining_portions <= 0 ? 'Sold out' : isFree ? 'Claim 1 portion' : 'Reserve 1 portion'}
                        </Text>
                    )}
                </TouchableOpacity>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    card: {
        backgroundColor: COLORS.card,
        borderRadius: 12,
        padding: 14,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: COLORS.border,
    },
    headerRow: { flexDirection: 'row', alignItems: 'flex-start' },
    item: { fontSize: 17, fontWeight: '800', color: COLORS.text },
    vendor: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
    priceBadge: { backgroundColor: '#e0f2fe', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
    priceText: { color: '#0369a1', fontWeight: '800', fontSize: 13 },
    freeBadge: { backgroundColor: COLORS.greenLight },
    freeText: { color: COLORS.green },
    metaRow: { marginTop: 10 },
    meta: { fontSize: 13, color: '#334155', marginBottom: 2 },
    tagRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
    tag: {
        fontSize: 11,
        backgroundColor: COLORS.greenLight,
        color: COLORS.green,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 10,
        marginRight: 6,
        marginBottom: 4,
        overflow: 'hidden',
        fontWeight: '600',
    },
    allergenTag: { backgroundColor: COLORS.amberLight, color: COLORS.amber },
    warning: { backgroundColor: COLORS.redLight, borderRadius: 8, padding: 8, marginTop: 8 },
    warningText: { color: COLORS.red, fontSize: 12, fontWeight: '600' },
    actionRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
    directionsBtn: {
        borderWidth: 1,
        borderColor: COLORS.green,
        borderRadius: 8,
        paddingVertical: 12,
        paddingHorizontal: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    directionsText: { color: COLORS.green, fontWeight: '700', fontSize: 14 },
    reserveBtn: { flex: 1, backgroundColor: COLORS.green, borderRadius: 8, padding: 12, alignItems: 'center' },
    reserveBtnWarn: { backgroundColor: COLORS.amber },
    reserveText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
