import type { IconName } from '../../ui';

export type AdminPage = 'overview' | 'reports' | 'tapau' | 'appeals' | 'stalls' | 'rewards' | 'finance';

/** What admin_overview() returns. */
export interface Overview {
    food_reports: number;
    tapau_disputes: number;
    appeals: number;
    refunds: number;
    stalls_suspended: number;
    meals_month: number;
    co2_month: number;
    tapau_month: number;
    subscribers: number;
    payforward_pool: number;
}

export const PAGES: { key: AdminPage; label: string; icon: IconName; iconOn: IconName; waiting?: keyof Overview }[] = [
    { key: 'overview', label: 'Overview', icon: 'grid-outline', iconOn: 'grid' },
    { key: 'reports', label: 'Food reports', icon: 'shield-checkmark-outline', iconOn: 'shield-checkmark', waiting: 'food_reports' },
    { key: 'tapau', label: 'Tapau Buddy', icon: 'bag-handle-outline', iconOn: 'bag-handle', waiting: 'tapau_disputes' },
    { key: 'appeals', label: 'Appeals', icon: 'chatbox-ellipses-outline', iconOn: 'chatbox-ellipses', waiting: 'appeals' },
    { key: 'stalls', label: 'Stalls', icon: 'storefront-outline', iconOn: 'storefront' },
    { key: 'rewards', label: 'Rewards', icon: 'gift-outline', iconOn: 'gift' },
    { key: 'finance', label: 'Finance', icon: 'cash-outline', iconOn: 'cash', waiting: 'refunds' },
];
