/**
 * A database food name as a person would write it (S25 r4 ADD-4).
 *
 * USDA names are an index, not a label: "Chicken, breast, boneless, skinless,
 * raw" sorts beside every other chicken because the noun leads and each
 * qualifier follows a comma. On a result row and in the diary it reads as a
 * form. Open Food Facts names arrive in whatever case the uploader typed, ALL
 * CAPS included.
 *
 * DISPLAY ONLY. Ranking, matching and the golden search fixtures read the
 * stored `description`; this runs where a name is drawn or becomes a meal's
 * label, so nothing that orders or finds foods changes.
 *
 * Deliberately conservative — a wrong rewrite is worse than the comma:
 * - ALL-CAPS names are sentence-cased; any other casing is kept, bar the first
 *   letter, which is raised.
 * - Only the FIRST comma is ever undone, and only when what follows it is one
 *   word from two closed lists: a cut or part that belongs after the noun
 *   ("Chicken, breast" → "Chicken breast"), or a kind that belongs before it
 *   ("Rice, white" → "White rice", "Beef, ground" → "Ground beef"). Anything
 *   else — "Chicken, broilers or fryers, breast" — is left exactly as it is.
 */

/** One word that names the part of the food: it follows the noun. */
const PART_AFTER = new Set([
  'breast', 'breasts', 'thigh', 'thighs', 'wing', 'wings', 'drumstick', 'drumsticks',
  'leg', 'legs', 'loin', 'tenderloin', 'tenderloins', 'fillet', 'fillets', 'filet',
  'steak', 'steaks', 'chop', 'chops', 'rib', 'ribs', 'shoulder', 'liver', 'yolk', 'yolks',
]);

/** One word that names the kind of the food: it goes in front of the noun. */
const KIND_BEFORE = new Set([
  'white', 'brown', 'wild', 'whole', 'ground', 'sweet', 'red', 'green', 'black', 'yellow',
  'cheddar', 'mozzarella', 'swiss', 'parmesan', 'feta', 'skim',
]);

/** "Egg, white" is the part (egg white), not the kind (white egg). */
const EGG = new Set(['egg', 'eggs']);

function raiseFirst(s: string): string {
  return s.length ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function lowerFirst(s: string): string {
  // An acronym or brand-like word ("USDA", "McDonald's") keeps its case.
  if (s.length > 1 && s.charAt(1) !== s.charAt(1).toLowerCase()) return s;
  return s.charAt(0).toLowerCase() + s.slice(1);
}

export function foodDisplayName(raw: string): string {
  let name = raw.replace(/\s+/g, ' ').trim();
  if (!name) return name;
  const letters = name.replace(/[^\p{L}]/gu, '');
  if (letters.length >= 3 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) {
    name = name.toLowerCase();
  }
  const parts = name.split(',').map((p) => p.trim());
  if (parts.length >= 2 && parts[0] && /^[\p{L}-]+$/u.test(parts[1])) {
    const noun = parts[0];
    const word = parts[1].toLowerCase();
    const egg = EGG.has(noun.toLowerCase());
    let joined: string | null = null;
    if (PART_AFTER.has(word) || (egg && (word === 'white' || word === 'whites'))) {
      joined = `${noun} ${word}`;
    } else if (KIND_BEFORE.has(word) && !egg) {
      joined = `${word} ${lowerFirst(noun)}`;
    }
    if (joined) name = [joined, ...parts.slice(2)].filter(Boolean).join(', ');
  }
  return raiseFirst(name);
}
