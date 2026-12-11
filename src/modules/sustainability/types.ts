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

/** One row of the `reward_store` table. */
export interface Reward {
    id: string;
    title: string;
    description: string | null;
    category: string | null;
    points_cost: number;
    stock: number | null; // null = unlimited
    vendor_id: string | null;
    is_active: boolean | null;
    created_at: string;
}

/** One row of `reward_redemptions`, joined with the reward title. */
export interface Redemption {
    id: string;
    student_id: string;
    reward_id: string | null;
    points_spent: number;
    redemption_code: string | null;
    status: string | null;
    created_at: string;
    reward_store: { title: string; category: string | null } | null;
}

/** What `redeem_reward` returns. */
export interface RedeemResult {
    redemption_id: string;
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
}

export type SustainabilityView = 'impact' | 'store' | 'history' | 'ranks';
