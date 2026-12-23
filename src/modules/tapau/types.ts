// v1.3 Tapau Buddy types. Shapes match the JSON returned by supabase/migrations/tapau_buddy.sql.

export type CaseReason = 'class_late' | 'emergency' | 'buddy_absent' | 'other';
export type CaseStatus = 'waiting' | 'given' | 'disputed' | 'resolved';

/** A missed handover that still needs an answer, a decision or a repayment. */
export interface TapauCase {
    member_id: string;
    run_id: string;
    i_am_buddy: boolean;
    other_name: string;
    item_name: string;
    meeting_point: string;
    status: CaseStatus;
    reason: CaseReason | null;
    note: string | null;
    due: string | null;
    outcome: string | null;
    owes: boolean;
    amount: number;
}

/** An open run in my desasiswa (list_tapau_runs). */
export interface TapauRun {
    run_id: string;
    listing_id: string;
    host_name: string;
    item_name: string;
    price: number;
    stall_name: string;
    campus_hub: string | null;
    meeting_point: string;
    collect_by: string;
    slots_left: number;
}

export interface HostedMember {
    member_id: string;
    name: string;
    status: 'joined' | 'collected' | 'delivered';
    amount_due: number;
    reported: boolean;
    accused: boolean; // the student says they never got it
    case_status: CaseStatus | null;
}

/** The run I am carrying. */
export interface HostedRun {
    run_id: string;
    reservation_id: string;
    status: 'open' | 'collected';
    meeting_point: string;
    slots: number;
    collect_by: string;
    collected_at: string | null;
    handover_by: string | null;
    item_name: string;
    stall_name: string;
    code: string; // group QR (TG-…)
    members: HostedMember[];
}

/** A meal someone is bringing me. */
export interface JoinedMeal {
    member_id: string;
    run_id: string;
    reservation_id: string;
    status: 'joined' | 'collected';
    item_name: string;
    host_name: string;
    meeting_point: string;
    collect_by: string;
    collected_at: string | null;
    handover_by: string | null;
    amount_due: number;
    reported: boolean;
    accused: boolean; // the buddy says I never showed up
    case_status: CaseStatus | null;
    code: string; // handover QR (TH-…)
}

/** Which run's chat is open. */
export interface ChatTarget {
    run_id: string;
    title: string;
    meeting_point: string;
    i_am_buddy: boolean;
}

export interface TapauMessage {
    id: number;
    mine: boolean;
    name: string;
    is_buddy: boolean;
    body: string;
    at: string;
}

/** Active demerits (last 90 days) and what they block. 2 demerits = 1 offence, 1 = a warning. */
export interface TapauStanding {
    demerits: number;
    suspended: boolean;
    no_reserve_until: string | null;
    no_tapau_until: string | null;
    last_reason?: string | null;
}

export interface MyTapau {
    hosting: HostedRun | null;
    joined: JoinedMeal[];
    cases: TapauCase[];
    carried: number;
    bonus_points: number;
    standing: TapauStanding | null;
}

export const EMPTY_TAPAU: MyTapau = { hosting: null, joined: [], cases: [], carried: 0, bonus_points: 0, standing: null };
