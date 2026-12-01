//Vendor module
export interface Vendor {
    id: string;
    owner_id: string;
    stall_name: string;
    campus_hub: string;
    operating_hours: string | null;
    halal_certified: boolean;
    is_suspended: boolean;
}

export interface MenuPreset {
    id: string;
    vendor_id: string;
    item_name: string;
    food_category: 'rice' | 'chicken' | 'vegetables' | 'noodles' | 'beverages' | 'other';
    default_weight_kg: number;
    default_price: number;
    dietary_tags: string[];
    allergens: string[];
}

export interface SurplusListing {
    id: string;
    vendor_id: string;
    item_name: string;
    food_category: string;
    weight_per_portion_kg: number;
    total_portions: number;
    remaining_portions: number;
    discounted_price: number;
    dietary_tags: string[];
    allergens: string[];
    safety_checklist_passed: boolean;
    expires_at: string;
    status: 'active' | 'sold_out' | 'expired' | 'cancelled';
    created_at: string;
}