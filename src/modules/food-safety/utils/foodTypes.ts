// UC-FS01: the proposal says the time limit depends on food type (perishable vs dry).
// NOTE: these hour limits are PLACEHOLDERS. Confirm with USM's food safety policy / your supervisor.
export type FoodType = 'perishable' | 'dry';

export const MAX_SAFE_HOURS: Record<FoodType, number> = {
  perishable: 4, // cooked rice, curries, noodles, anything kept hot/cold
  dry: 24,       // packaged snacks, bread, biscuits
};

export function latestSafeExpiry(foodType: FoodType, preparedAt: Date = new Date()): Date {
  return new Date(preparedAt.getTime() + MAX_SAFE_HOURS[foodType] * 3_600_000);
}

/** Returns an error message if the vendor's chosen expiry is longer than allowed, else null. */
export function validateExpiry(expiresAt: Date, foodType: FoodType, preparedAt: Date = new Date()): string | null {
  if (expiresAt.getTime() <= Date.now()) return 'Expiry time must be in the future.';
  if (expiresAt.getTime() > latestSafeExpiry(foodType, preparedAt).getTime()) {
    return `${foodType === 'perishable' ? 'Perishable' : 'Dry'} food can be listed for at most ${MAX_SAFE_HOURS[foodType]} hours.`;
  }
  return null;
}

// listings.food_category / menu_presets.food_category -> perishable or dry.
// Anything not listed is treated as perishable (the safer default). Extend this list with your team's categories.
const DRY_CATEGORIES = ['bread', 'pastry', 'cake', 'biscuit', 'snack', 'packaged', 'kuih'];

export function foodTypeFromCategory(category: string | null | undefined): FoodType {
  return DRY_CATEGORIES.includes((category ?? '').trim().toLowerCase()) ? 'dry' : 'perishable';
}
