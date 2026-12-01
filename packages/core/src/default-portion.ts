import { type ServingOption, sortServings } from './food-search';

/**
 * The portion a one-tap add logs for a database food (S25 r5 SRCH-1).
 *
 * The plain rule — the first portion in the user's unit order — logged "1 slice
 * (12 g)" of deli chicken and "1 oz (28 g)" of a chicken breast: a garnish, not
 * the meal anybody tapping ⊕ on a meat just ate. So for a meat, fish or other
 * protein main whose first portion is smaller than a meal, the default is:
 *
 * 1. the smallest household portion of at least {@link MEAL_PORTION_MIN_G}
 *    (3 oz, the reference serving of cooked meat) — "1 medium breast (120 g)";
 * 2. else one whole piece of at least {@link PIECE_MIN_G} ("1 thigh (70 g)");
 * 3. else the food's 100 g row.
 *
 * Anything else keeps its first portion: a slice of bread, a tablespoon of
 * butter and an ounce of nuts ARE what people eat. Display and default only —
 * the search's ranking and its golden fixtures never read this.
 */
export const MEAL_PORTION_MIN_G = 85;
export const PIECE_MIN_G = 50;
/** Past this a "portion" is a whole roast or a package, not a plate. */
const MEAL_PORTION_MAX_G = 400;

const MAIN =
  /\b(chicken|turkey|beef|steak|pork|ham|lamb|veal|duck|goose|venison|bison|fish|salmon|tuna|cod|tilapia|halibut|trout|haddock|pollock|catfish|mahi|swordfish|snapper|shrimp|prawns?|scallops?|crab|lobster|tofu|tempeh|seitan)\b/i;
/** Foods named for a meat that are eaten by the spoon, strip or slice. */
const NOT_MAIN =
  /\b(jerky|bacon|broth|bouillon|stock|gravy|soup|spread|sauce|seasoning|flavou?r(ed)?|nuggets?|lard|oil|sticks?|dressing|baby ?food|babyfood|liver ?wurst|pate)\b|(^|[^\w-])fat([^\w-]|$)/i;
const PIECE =
  /^1\s+(small|medium|large|whole)?\s*(breast|thigh|drumstick|leg|fillet|filet|steak|chop|piece|patty|burger|cutlet|tenderloin)\b/i;

/** A meat, fish or protein main — eaten by the plate, not the slice. */
export function isMealSizedFood(description: string): boolean {
  return MAIN.test(description) && !NOT_MAIN.test(description);
}

export function defaultPortion(
  servings: readonly ServingOption[] | undefined,
  description: string,
  unitSystem: 'us' | 'metric' = 'us',
): ServingOption | null {
  if (!servings?.length) return null;
  const sorted = sortServings([...servings], unitSystem);
  const first = sorted[0];
  if (!(first.grams > 0) || first.grams >= MEAL_PORTION_MIN_G || !isMealSizedFood(description)) return first;
  const portions = sorted.filter((s) => s.kind === 'portion' && s.grams > 0 && s.grams <= MEAL_PORTION_MAX_G);
  const meal = portions.filter((s) => s.grams >= MEAL_PORTION_MIN_G).sort((a, b) => a.grams - b.grams)[0];
  if (meal) return meal;
  const piece = portions.find((s) => s.grams >= PIECE_MIN_G && PIECE.test(s.label));
  if (piece) return piece;
  return sorted.find((s) => s.kind === 'per100g') ?? first;
}
