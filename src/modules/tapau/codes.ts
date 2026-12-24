import { CaseReason } from './types';

// QR contents are the plain codes, so they can also be typed in if a camera won't scan.
const GROUP = /^TG-[0-9A-F]{8}$/;
const HANDOVER = /^TH-[0-9A-F]{6}$/;

/** The vendor scans this one: every meal in the run. */
export function parseGroupCode(raw: string): string | null {
    const code = raw.trim().toUpperCase();
    return GROUP.test(code) ? code : null;
}

/** The buddy scans this one: a single student's meal. */
export function parseHandoverCode(raw: string): string | null {
    const code = raw.trim().toUpperCase();
    return HANDOVER.test(code) ? code : null;
}

export const MEETING_POINTS = ['Main lobby', 'Guard house', 'Common room', 'Laundry area'];

/** Both sides can report a failed handover this long after the food is collected. */
export const REPORT_AFTER_MIN = 15;

export function canReport(collectedAt: string | null): boolean {
    return !!collectedAt && Date.now() >= new Date(collectedAt).getTime() + REPORT_AFTER_MIN * 60000;
}

/** Shown before anyone offers or joins, so the penalty is never a surprise. */
export const SCAN_RULE = 'The handover QR must be scanned when you meet. If you miss it without a good reason, you cannot reserve any food until you pay for the meal, and then for 3 more days. Repeat offences mean 7 days, then suspension.';

/** 2 demerits = 1 offence. Mirrors tapau_standing() in tapau_buddy.sql (wording only; the database decides). */
export function waitDays(demerits: number): number {
    return demerits >= 4 ? 7 : demerits >= 2 ? 3 : 0;
}

export const REASONS: { value: CaseReason; label: string }[] = [
    { value: 'class_late', label: 'Class or exam ran late' },
    { value: 'emergency', label: 'Emergency or unwell' },
    { value: 'buddy_absent', label: 'Buddy was not there' },
    { value: 'other', label: 'Other' },
];

export function reasonLabel(value: CaseReason): string {
    return REASONS.find((r) => r.value === value)?.label ?? 'Other';
}

export function when(iso: string | null): string {
    return iso ? new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
}

/** The database writes "Did not show up; reason rejected by an admin". Shown as sentences. */
export function penaltyText(reason: string): string {
    const parts = reason.split(';').map((p) => p.trim().replace(/\.$/, '')).filter(Boolean);
    return parts.map((p) => `${p[0].toUpperCase()}${p.slice(1)}.`).join(' ');
}

export { rm } from '../../lib/money';
