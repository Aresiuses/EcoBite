import { Alert, Linking } from 'react-native';
import { FeedListing, StudentProfile } from './types';

/**
 * Open Google Maps (app if installed, otherwise browser) with directions to a campus hub.
 * Event / faculty venues have no fixed spot, so they fall back to USM main campus.
 */
export async function openDirections(campusHub: string | null | undefined): Promise<void> {
    const place = campusHub && !campusHub.startsWith('Event')
        ? `${campusHub}, Universiti Sains Malaysia, Penang`
        : 'Universiti Sains Malaysia, Penang';
    const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}&travelmode=walking`;
    try {
        await Linking.openURL(url);
    } catch {
        Alert.alert('Could not open Maps', `Search for "${place}" in Google Maps.`);
    }
}

/** Minutes left until the listing's pickup deadline (negative = already expired). */
export function minutesLeft(expiresAt: string): number {
    return Math.floor((new Date(expiresAt).getTime() - Date.now()) / 60000);
}

export function formatDeadline(expiresAt: string): string {
    return new Date(expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatPrice(price: number): string {
    return price <= 0 ? 'FREE' : `RM ${price.toFixed(2)}`;
}

/** Allergens in the listing that the student said they are allergic to (case-insensitive). */
export function allergenConflicts(listing: FeedListing, profile: StudentProfile | null): string[] {
    const mine = (profile?.allergies ?? []).map((a) => a.toLowerCase());
    return (listing.allergens ?? []).filter((a) => mine.includes(a.toLowerCase()));
}

/** True if the listing meets the student's dietary requirements (Halal / Vegetarian). */
export function meetsDiet(listing: FeedListing, profile: StudentProfile | null): boolean {
    const needs = profile?.dietary_prefs ?? [];
    const tags = (listing.dietary_tags ?? []).map((t) => t.toLowerCase());
    const halal = tags.includes('halal') || !!listing.vendors?.halal_certified;
    if (needs.includes('Halal') && !halal) return false;
    if (needs.includes('Vegetarian') && !tags.includes('vegetarian') && listing.food_category !== 'vegetables') {
        return false;
    }
    return true;
}

/**
 * Rule-based preference match used for "new drop" alerts (UC-S03):
 * right diet, no allergen clash, and (if the student picked hubs) at one of their hubs.
 */
export function matchesPreferences(listing: FeedListing, profile: StudentProfile | null): boolean {
    if (!profile) return false;
    if (!meetsDiet(listing, profile)) return false;
    if (allergenConflicts(listing, profile).length > 0) return false;
    const hubs = profile.preferred_hubs ?? [];
    if (hubs.length > 0 && listing.vendors && !hubs.includes(listing.vendors.campus_hub)) return false;
    return true;
}

/** The RPC may return a string, an object, or a one-row array. Pull the qr_token out of any of them. */
export function extractQrToken(data: unknown): string | null {
    if (!data) return null;
    if (typeof data === 'string') return data;
    const row = Array.isArray(data) ? data[0] : data;
    if (row && typeof row === 'object') {
        const r = row as Record<string, unknown>;
        const token = r.qr_token ?? r.token ?? r.reserve_surplus_food;
        if (typeof token === 'string') return token;
    }
    return null;
}
