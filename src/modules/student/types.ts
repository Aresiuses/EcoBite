// Student-module types. Kept here (not in src/types/database.ts) to avoid
// merge conflicts on the shared file. Move them over once the team agrees.
import { SurplusListing } from '../../types/database';

export interface StudentProfile {
    id: string;
    email: string;
    full_name: string | null;
    role: 'student' | 'vendor' | 'admin';
    desasiswa: string | null;
    dietary_prefs: string[] | null; // e.g. ['Halal', 'Vegetarian']
    allergies: string[] | null;           // e.g. ['Nuts', 'Dairy']
    preferred_hubs: string[] | null;      // e.g. ['Cafeteria Restu Saujana']
    notify_new_drops: boolean | null;
    total_co2_saved_kg?: number | null;
    eco_points?: number | null;
}

// Listing joined with its vendor, as returned by
// supabase.from('listings').select('*, vendors(stall_name, campus_hub, halal_certified)')
export interface FeedListing extends SurplusListing {
    vendors: {
        stall_name: string;
        campus_hub: string;
        halal_certified: boolean;
        is_suspended?: boolean | null;
    } | null;
}

// Set by reserve_surplus_food ('pending') and verify_qr_claim ('claimed' / 'expired')
export type ReservationStatus = 'pending' | 'claimed' | 'expired' | 'cancelled';

export interface Reservation {
    id: string;
    listing_id: string;
    student_id: string;
    portions_reserved: number;
    qr_token: string;
    status: ReservationStatus | string;
    pickup_deadline: string; // LEAST(listing.expires_at, reserved_at + 15 min)
    created_at: string;
    claimed_at?: string | null;
    byoc_verified?: boolean | null;
    co2_prevented_kg?: number | null;
    points_awarded?: number | null;
    listings: FeedListing | null;
    // One-to-one (reservation_id is unique), so Supabase returns an object; typed loosely to be safe.
    reservation_feedback:
        | { rating: number; comment: string | null }
        | { rating: number; comment: string | null }[]
        | null;
}
