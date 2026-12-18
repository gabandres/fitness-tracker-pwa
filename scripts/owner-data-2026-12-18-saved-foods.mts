/**
 * Owner data, requested 2026-12-18: two My Foods entries, skipped if one with
 * the same name already exists. No other account is opened.
 *
 * What the read found (2026-12-18): neither name is in My Foods. A different,
 * generic "Mixed steamed vegetables (broccoli/cauliflower/carrot)" 30/2
 * [ld7ZBQZSl0V7ojXZJxnB] and "Kirkland 88/12 ground beef, raw" exist and stay.
 *
 * Each is stored with its serving in grams (servingSize + servingUnit 'g'), so
 * the app scales it by weight: 35/122 = 0.287 kcal/g, 3/122 = 0.025 g P/g;
 * 160/112 = 1.43 kcal/g, 22/112 = 0.196 g P/g. A My Foods entry has calories,
 * protein, carbs and fat only: fibre, sodium, potassium, saturated fat and the
 * turkey's cooked-weight note have no field and are not stored.
 *
 * Dry run unless `--apply`; a re-run plans nothing.
 *
 *   npx jiti scripts/owner-data-2026-12-18-saved-foods.mts [--apply]
 */
import { open, type SavedMealInput } from './lib/user-data.mts';

const FOODS: (SavedMealInput & { perG: [number, number] })[] = [
  { name: 'Kirkland Organic Frozen Veg Mix (broccoli, cauliflower, carrots)', brand: 'Kirkland Signature', servingSize: 122, servingUnit: 'g', calories: 35, protein: 3, carbs: 7, fat: 0, perG: [0.287, 0.025] },
  { name: 'Butterball Fresh Ground Turkey 93/7 (RAW)', brand: 'Butterball', servingSize: 112, servingUnit: 'g', calories: 160, protein: 22, carbs: 0, fat: 8, perG: [1.43, 0.196] },
];

const s = await open('owner-data-2026-12-18-saved-foods');
const owner = await s.user('gabrielandresbermudez@gmail.com');
const mine = (await owner.collection('customFoods').get()).docs;

for (const { perG, ...f } of FOODS) {
  const k = f.calories / f.servingSize!, p = f.protein / f.servingSize!;
  if (Math.abs(k - perG[0]) > 0.005 || Math.abs(p - perG[1]) > 0.001) s.problem(`${f.name}: ${k.toFixed(3)} kcal/g, ${p.toFixed(3)} g P/g, not ${perG[0]}/${perG[1]}`);
  const same = mine.filter((d) => String(d.get('name') ?? '').trim().toLowerCase() === f.name.toLowerCase());
  if (same.length) { s.note(`skip (exists): "${f.name}" [${same.map((d) => d.id).join(', ')}]`); continue; }
  s.saveMeal(owner, 'myFoods', f);
}
s.note('not stored (no field): fibre, sodium, potassium, saturated fat, the turkey cooked-weight note');

await s.run({
  report: async () => {
    const all = (await owner.collection('customFoods').get()).docs;
    for (const f of FOODS) {
      for (const d of all.filter((x) => x.get('name') === f.name)) {
        const g = d.data();
        console.log(`[${d.id}] "${g.name}" brand ${g.brand ?? '—'} · ${g.servingSize} ${g.servingUnit} = ${g.calories} kcal · P${g.protein} · C${g.carbs ?? '—'} · F${g.fat ?? '—'} · source ${g.source} → ${(g.calories / g.servingSize).toFixed(3)} kcal/g, ${(g.protein / g.servingSize).toFixed(3)} g P/g`);
      }
    }
  },
});
