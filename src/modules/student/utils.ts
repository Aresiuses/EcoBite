import { Alert, Linking } from 'react-native';
import { rm } from '../../lib/money';
import { FeedListing, StudentProfile } from './types';
import { findAllergenConflicts } from '../food-safety';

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
    return price <= 0 ? 'FREE' : rm(price);
}

/** Allergens in the listing that the student said they are allergic to (case-insensitive). */
export function allergenConflicts(listing: FeedListing, profile: StudentProfile | null): string[] {
    return findAllergenConflicts(listing.allergens, profile?.allergies);
}

/** True if the listing meets the student's dietary requirements (Halal / Vegetarian). */
export function meetsDiet(listing: FeedListing, profile: StudentProfile | null): boolean {
    const needs = profile?.dietary_prefs ?? [];
    const tags = (listing.dietary_tags ?? []).map((t) => t.toLowerCase());
    const halal = tags.includes('halal') || !!listing.vendors?.halal_certified;
    if (needs.includes('Halal') && !halal) return false;
    if (needs.includes('Vegetarian') && !tags.includes('vegetarian')) {
        // v1.1 multi-category: count it as vegetarian only if it has vegetables and no chicken
        const cats = listing.food_categories?.length ? listing.food_categories : [listing.food_category];
        if (!cats.includes('vegetables') || cats.includes('chicken')) return false;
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
