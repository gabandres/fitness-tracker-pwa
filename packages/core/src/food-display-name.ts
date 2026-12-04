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

/** Longest a name's title line runs before its remaining clauses move to the
 *  subtitle — about one line of a result row on a 360 dp phone. */
const TITLE_MAX = 30;
/** Most comma segments the title keeps ("Chicken breast, fried, coated"). */
const TITLE_SEGMENTS = 3;

/** A preparation clause, not a short qualifier: it reads as detail. */
function isClause(seg: string): boolean {
  return (
    /[/%(]/.test(seg) ||
    /\b(eaten|from|with|without|prepared|includes?|added|made|ready|enriched|fortified|unenriched|cooked|raw)\b/i.test(seg) ||
    seg.split(/\s+/).length >= 3
  );
}

/** Split on commas that are not inside parentheses. */
function splitSegments(name: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of name) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out.filter(Boolean);
}

/**
 * A database food name as a result row draws it (S25 r5 SRCH-1): a short
 * `title` — the food and its first short qualifiers — and the USDA preparation
 * clauses ("skin / coating eaten, from raw") as a `detail` subtitle, instead of
 * one bold two-line run cut off mid-clause.
 *
 * DISPLAY ONLY, like {@link foodDisplayName}: the full name is still what is
 * spoken and what a pick logs; ranking never sees this.
 */
export function foodNameParts(raw: string): { title: string; detail: string | null } {
  const name = foodDisplayName(raw);
  const segs = splitSegments(name);
  // A name that fits a line is drawn whole: "Banana, raw" has nothing to move.
  if (segs.length <= 1 || name.length <= TITLE_MAX) return { title: name, detail: null };
  let title = segs[0];
  let i = 1;
  while (
    i < segs.length &&
    i < TITLE_SEGMENTS &&
    !isClause(segs[i]) &&
    `${title}, ${segs[i]}`.length <= TITLE_MAX
  ) {
    title = `${title}, ${segs[i]}`;
    i++;
  }
  const rest = segs.slice(i);
  // The cut names the food (S25 r15 SRCH-1): five rotisserie rows all titled
  // "Chicken, broiler, rotisserie" differed only in the grey line. When the
  // cut ("breast", "thigh") fell to the detail, it joins the noun in the title
  // with its meat/skin qualifier ("Chicken breast, meat only"), and the
  // qualifiers it passed move to the detail, in order. No word is dropped.
  const cutAt = rest.findIndex((s) => CUT.test(s));
  if (cutAt >= 0 && !/\s/.test(segs[0])) {
    const m = CUT.exec(rest[cutAt])!;
    const moved = new Set([cutAt]);
    let qualifier = m[2] ? m[2].toLowerCase() : null;
    if (!qualifier && cutAt + 1 < rest.length && SKIN.test(rest[cutAt + 1])) {
      qualifier = rest[cutAt + 1];
      moved.add(cutAt + 1);
    }
    const cutTitle = `${segs[0]} ${m[1].toLowerCase()}${qualifier ? `, ${qualifier}` : ''}`;
    const detail = [...segs.slice(1, i), ...rest.filter((_, k) => !moved.has(k))].join(', ');
    return { title: cutTitle, detail: detail || null };
  }
  return { title, detail: rest.join(', ') || null };
}

/** A cut of meat as its own segment, with an optional trailing qualifier
 *  ("back meat only"). */
const CUT = /^(breast|thigh|drumstick|wing|back|leg|neck|skin|tenderloins?)(?:\s+(meat only|meat and skin))?$/i;
/** How much of the cut: "meat only", "meat and skin", "skin eaten". */
const SKIN = /^(meat only|meat and skin|skin(?: \/ coating)? (?:not )?eaten|with skin|without skin|skinless)$/i;
