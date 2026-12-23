import { Ionicons } from '@expo/vector-icons';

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

export const PAGES: { key: AdminPage; label: string; icon: keyof typeof Ionicons.glyphMap; waiting?: keyof Overview }[] = [
    { key: 'overview', label: 'Overview', icon: 'grid-outline' },
    { key: 'reports', label: 'Food reports', icon: 'shield-checkmark-outline', waiting: 'food_reports' },
    { key: 'tapau', label: 'Tapau Buddy', icon: 'bag-handle-outline', waiting: 'tapau_disputes' },
    { key: 'appeals', label: 'Appeals', icon: 'chatbox-ellipses-outline', waiting: 'appeals' },
    { key: 'stalls', label: 'Stalls', icon: 'storefront-outline' },
    { key: 'rewards', label: 'Rewards', icon: 'gift-outline' },
    { key: 'finance', label: 'Finance', icon: 'cash-outline', waiting: 'refunds' },
];
