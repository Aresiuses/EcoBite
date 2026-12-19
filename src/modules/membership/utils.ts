import { DemoMethod } from './types';

export const COLORS = {
    green: '#16a34a',
    greenDark: '#15803d',
    greenLight: '#dcfce7',
    bg: '#f8fafc',
    card: '#ffffff',
    border: '#e2e8f0',
    text: '#0f172a',
    muted: '#64748b',
    red: '#dc2626',
    redLight: '#fee2e2',
    amber: '#b45309',
    amberLight: '#fef3c7',
    pink: '#db2777',
    pinkLight: '#fce7f3',
};

export const DEMO_METHODS: { key: DemoMethod; label: string; icon: string }[] = [
    { key: 'demo_fpx', label: 'Online banking (FPX)', icon: 'business-outline' },
    { key: 'demo_card', label: 'Debit / credit card', icon: 'card-outline' },
    { key: 'demo_ewallet', label: 'E-wallet (TNG / GrabPay)', icon: 'wallet-outline' },
];

export function rm(n: number | string | null | undefined): string {
    return `RM${Number(n ?? 0).toFixed(2)}`;
}

export function formatDate(iso: string | null | undefined): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

/** "2026-12-31" (a plain date from the database) -> "Thu, 31 Dec" without time-zone shifts. */
export function formatPlainDate(ymd: string): string {
    const [y, m, d] = ymd.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
}

/** Today's date in Malaysia as YYYY-MM-DD (matches my_today() in the database). */
export function malaysiaToday(): string {
    const now = new Date(Date.now() + 8 * 3600_000);
    return now.toISOString().slice(0, 10);
}

/** The last 7 days of the current Malaysian month, from today onwards (Pay Forward Day choices). */
export function payForwardDateChoices(): string[] {
    const today = malaysiaToday();
    const [y, m] = today.split('-').map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const out: string[] = [];
    for (let d = lastDay - 6; d <= lastDay; d++) {
        const ymd = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        if (ymd >= today) out.push(ymd);
    }
    return out;
}

function ymdToUtc(ymd: string): number {
    const [y, m, d] = ymd.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
}

/** Whole days from today (Malaysia) to a YYYY-MM-DD date. 0 = today. */
export function daysUntil(ymd: string): number {
    return Math.round((ymdToUtc(ymd) - ymdToUtc(malaysiaToday())) / 86_400_000);
}
