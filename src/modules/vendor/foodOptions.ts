// Shared option lists for vendor forms (Quick Drop + Stall Profile presets).
// Keep in sync with src/modules/student/constants.ts (FOOD_CATEGORIES, ALLERGEN_OPTIONS).
import { foodTypeFromCategory, FoodType } from '../food-safety';

export const FOOD_CATEGORIES = ['rice', 'chicken', 'vegetables', 'noodles', 'beverages', 'other'] as const;
export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

export const ALLERGEN_OPTIONS = ['Nuts', 'Seafood', 'Gluten', 'Dairy', 'Eggs', 'Soy'];

/** Categories of a listing/preset row: the new list if present, else the old single column. */
export function categoriesOf(row: { food_category?: string | null; food_categories?: string[] | null }): string[] {
    if (row.food_categories && row.food_categories.length > 0) return row.food_categories;
    return row.food_category ? [row.food_category] : [];
}

/** Toggle an item in a list, keeping the order it was picked in (first pick = main category). */
export function toggleInList<T>(list: T[], item: T): T[] {
    return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

/** Strictest food type across all categories: perishable if any category is perishable. */
export function foodTypeOfCategories(categories: string[]): FoodType {
    return categories.some((c) => foodTypeFromCategory(c) === 'perishable') ? 'perishable' : 'dry';
}
