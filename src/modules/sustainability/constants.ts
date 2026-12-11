// Shared constants for the Sustainability module (Module 3).
// Colours match the Student module and App.tsx so the app looks like one product.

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
    blue: '#2563eb',
    blueLight: '#dbeafe',
};

/**
 * Typical full price of a USM cafeteria meal, used to estimate "money saved"
 * (listings only store the surplus price, not the original price).
 */
export const TYPICAL_MEAL_PRICE_RM = 6.0;

/**
 * Approximate real-life equivalents for 1 kg CO2e (UC-SU02).
 * Rounded figures, shown to students as "about".
 *  - Average petrol car: ~0.17 kg CO2e per km driven
 *  - One full smartphone charge: ~0.0124 kg CO2e
 *  - One mature tree absorbs ~21 kg CO2 per year  -> ~0.0575 kg per day
 */
export const EQUIVALENTS = {
    carKmPerKg: 1 / 0.17,
    phoneChargesPerKg: 1 / 0.0124,
    treeDaysPerKg: 1 / 0.0575,
};

export const REWARD_CATEGORY_ICON: Record<string, string> = {
    voucher: 'ticket-outline',
    container: 'cube-outline',
    merch: 'gift-outline',
    other: 'star-outline',
};
