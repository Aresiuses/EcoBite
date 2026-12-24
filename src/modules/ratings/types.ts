// Shapes returned by supabase/migrations/vendor_ratings.sql
export interface Review {
    rating: number;
    comment: string | null;
    item_name: string;
    at: string;
    student: string | null; // admins only; vendors never get a name
}

export interface StallReviews {
    average: number | null;
    ratings: number;
    stars: number[]; // how many gave 5, 4, 3, 2 and 1 stars
    reviews: Review[]; // the newest 50
}

export interface StallRating {
    vendor_id: string;
    stall_name: string;
    campus_hub: string | null;
    average: number | null;
    ratings: number;
}
