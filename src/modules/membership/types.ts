// Membership module (v1.2): subscriptions, festival pricing, refunds and Pay Forward.
// Column names match supabase/migrations/membership_payforward.sql.

export type PlanId = 'monthly' | 'annual';
export type DemoMethod = 'demo_fpx' | 'demo_card' | 'demo_ewallet';

export interface PlanPrice {
    plan: PlanId;
    label: string;
    months: number;
    base_price: number;
    price: number;
    discount_percent: number;
    promo_name: string | null;
    promo_ends_on: string | null;
}

export interface MySubscription {
    id: string;
    plan: PlanId;
    price_paid: number;
    promo_name: string | null;
    starts_at: string;
    ends_at: string;
    status: 'active' | 'refunded';
    payment_reference: string | null;
    claimed_count: number;
    refund_status: 'pending' | 'approved' | 'denied' | null;
    refund_note: string | null;
    refund_eligible: boolean;
}

export interface MyMembership {
    require_subscription: boolean;
    active: boolean;
    active_until: string | null;
    refund_window_days: number;
    subscriptions: MySubscription[];
}

export interface PayForwardStatus {
    balance: number;
    promo_date: string;          // YYYY-MM-DD (Malaysia)
    is_promo_day: boolean;
    is_override: boolean;
    donated_this_month: number;
    donors_this_month: number;
    meals_covered_this_month: number;
    my_total_donated: number;
}

export interface FestivalPromotion {
    id: string;
    name: string;
    starts_on: string;
    ends_on: string;
    discount_percent: number;
    applies_to: PlanId[];
    is_active: boolean;
    created_at: string;
}

export interface RefundRequestRow {
    id: string;
    student_id: string;
    student_email: string | null;
    student_name: string | null;
    plan: PlanId;
    amount: number;
    starts_at: string;
    ends_at: string;
    claimed_now: number;
    reason: string | null;
    status: 'pending' | 'approved' | 'denied';
    admin_note: string | null;
    created_at: string;
}

export interface PayoutRow {
    vendor_id: string;
    stall_name: string | null;
    meals: number;
    owed: number;
}

export interface FinanceSummary {
    active_subscribers: number;
    subscription_revenue_month: number;
    subscription_revenue_total: number;
    refunded_total: number;
    pending_refunds: number;
    require_subscription: boolean;
}

export type MembershipView = 'plan' | 'payforward' | 'legal';
