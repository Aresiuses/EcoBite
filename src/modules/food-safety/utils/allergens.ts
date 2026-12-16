// UC-FS03: allergen cross-referencing (pure functions, no UI)

// Canonical allergen groups. These MUST match the tags vendors can pick in QuickDropScreen
// (Nuts, Seafood, Gluten, Dairy, Eggs, Soy). Student profile screens should offer the same list.
// Groups are coarse on purpose: a peanut-allergic student is blocked from anything tagged "Nuts".
const SYNONYMS: Record<string, string[]> = {
  nuts: ['nuts', 'nut', 'peanut', 'peanuts', 'groundnut', 'kacang', 'kacang tanah', 'tree nut', 'almond', 'cashew', 'walnut', 'kacang gajus'],
  seafood: ['seafood', 'shellfish', 'fish', 'prawn', 'shrimp', 'udang', 'crab', 'ketam', 'sotong', 'squid', 'ikan', 'ikan bilis'],
  gluten: ['gluten', 'wheat', 'gandum'],
  dairy: ['dairy', 'milk', 'susu', 'cheese', 'butter'],
  eggs: ['eggs', 'egg', 'telur'],
  soy: ['soy', 'soya', 'soybean', 'kicap'],
};

export const COMMON_ALLERGENS = ['Nuts', 'Seafood', 'Gluten', 'Dairy', 'Eggs', 'Soy'];

const clean = (s: string) => s.trim().toLowerCase();

export function canonicalAllergen(raw: string): string {
  const v = clean(raw);
  for (const [canon, words] of Object.entries(SYNONYMS)) {
    if (canon === v || words.includes(v)) return canon;
  }
  return v; // unknown allergen: compare as-is
}

/** Returns the student's allergies that appear in the listing's allergen tags. */
export function findAllergenConflicts(
  listingAllergens: string[] | null | undefined,
  studentAllergies: string[] | null | undefined,
): string[] {
  if (!listingAllergens?.length || !studentAllergies?.length) return [];
  const present = new Set(listingAllergens.map(canonicalAllergen));
  const hits = studentAllergies
    .map(canonicalAllergen)
    .filter((a) => present.has(a));
  return Array.from(new Set(hits));
}

// ---- Dietary requirements (Halal / Vegetarian / Vegan...) ----
// profiles.dietary_prefs = what the student needs; listings.dietary_tags = what the food satisfies.
export function findDietaryMismatches(
  listingTags: string[] | null | undefined,
  studentPrefs: string[] | null | undefined,
): string[] {
  if (!studentPrefs?.length) return [];
  const tags = new Set((listingTags ?? []).map(clean));
  return studentPrefs.filter((pref) => {
    const p = clean(pref);
    if (tags.has(p)) return false;
    if (p === 'vegetarian' && tags.has('vegan')) return false; // vegan food is vegetarian
    return true;
  });
}
