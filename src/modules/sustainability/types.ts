// Sustainability-module types. Kept here (not in src/types/database.ts) to avoid
// merge conflicts on the shared file. Column names match supabase/migrations/sustainability_module.sql.

/** One row of the `sustainability_summary` view (logged-in student only). */
export interface SustainabilitySummary {
    student_id: string;
    desasiswa: string | null;
    points_balance: number;
    meals_rescued: number;
    food_rescued_kg: number;
    co2_saved_kg: number;
    points_earned: number;
    byoc_count: number;
    amount_paid_rm: number;
    points_spent: number;
}

/** One row of the `reward_store` table (id is a bigint in the team's database). */
export interface Reward {
    id: number;
    title: string | null;
    reward_name: string | null; // older name column, kept in sync with `title` by a trigger
    description: string | null;
    category: string | null;
    points_cost: number;
    stock: number | null;
    vendor_id: string | null;
    is_active: boolean | null;
    created_at: string;
}

/** One row of `reward_redemptions`, joined with the reward title. */
export interface Redemption {
    id: number;
    student_id: string;
    reward_id: number | null;
    points_spent: number | null;
    points_used: number | null; // older column, kept equal to points_spent
    redemption_code: string | null;
    status: string | null;
    created_at: string;
    used_at?: string | null; // v1.1: set when a vendor scans the voucher
    reward_store: { title: string; category: string | null } | null;
}

/** What `redeem_reward` returns. */
export interface RedeemResult {
    redemption_id: number;
    reward_title: string;
    code: string;
    points_spent: number;
    new_balance: number;
}

/** One row of the `desasiswa_leaderboard` view. */
export interface DesasiswaRow {
    desasiswa: string;
    residents: number;
    active_students: number;
    meals_rescued: number;
    co2_saved_kg: number;
    co2_per_resident_kg: number;
}

/** A single line in the points history (earned from a claim, or spent on a reward). */
export interface LedgerEntry {
    id: string;
    kind: 'earned' | 'spent';
    title: string;
    subtitle: string;
    points: number;
    date: string;
    voucher?: Voucher; // v1.1: spent entries carry their voucher so the QR can be re-opened
}

/** v1.1: a reward voucher the student shows at the counter as a QR code. */
export interface Voucher {
    code: string;
    title: string;
    status: 'issued' | 'used' | string;
    usedAt?: string | null;
    pointsSpent?: number;
    newBalance?: number; // only right after redeeming
}

export type SustainabilityView = 'impact' | 'store' | 'history' | 'ranks';
