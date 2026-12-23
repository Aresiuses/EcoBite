//Vendor module
export interface Vendor {
    id: string;
    owner_id: string;
    stall_name: string;
    campus_hub: string;
    operating_hours: string | null;
    halal_certified: boolean;
    is_suspended: boolean;
    desasiswa?: string | null; // v1.2: nearest desasiswa (reward partner stalls)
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
    food_categories?: string[] | null; // v1.1 multi-select (first = main category for CO2e)
    // v1.1 drop templates (supabase/migrations/vendor_templates.sql)
    default_portions?: number | null;
    default_expiry_minutes?: number | null;
    use_count?: number | null;
    last_used_at?: string | null;
}

export interface SurplusListing {
    id: string;
    vendor_id: string;
    item_name: string;
    food_category: string;
    food_categories?: string[] | null; // v1.1 multi-select (first = main category for CO2e)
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