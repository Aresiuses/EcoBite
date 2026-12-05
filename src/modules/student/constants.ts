// Shared option lists for the Student module.
// Keep HUBS and ALLERGENS in sync with the Vendor module
// (VendorProfileScreen.tsx -> USM_CAFETERIA_HUBS, QuickDropScreen.tsx -> ALLERGEN_OPTIONS)
// so that filtering and allergen matching line up exactly.

export const CAMPUS_HUBS = [
    'Cafeteria Restu Saujana',
    'Cafeteria Bakti Permai',
    'Cafeteria Indah Kembara',
    'Cafeteria Tekun',
    'Cafeteria Aman Damai',
    'Event / Faculty Venue',
];

export const DIETARY_OPTIONS = ['Halal', 'Vegetarian'];

export const ALLERGEN_OPTIONS = ['Nuts', 'Seafood', 'Gluten', 'Dairy', 'Eggs', 'Soy'];

export const FOOD_CATEGORIES = ['rice', 'chicken', 'vegetables', 'noodles', 'beverages', 'other'];

export const PRICE_FILTERS = ['all', 'free', 'discounted'] as const;
export type PriceFilter = (typeof PRICE_FILTERS)[number];

export const PICKUP_FILTERS = ['any', '30', '60'] as const; // minutes left before pickup deadline
export type PickupFilter = (typeof PICKUP_FILTERS)[number];

export const COLORS = {
    green: '#16a34a',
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
};
