/**
 * Comparison-page data. Each entry powers /vs/<slug>. Honesty is the
 * brand here: comparison-intent traffic ("Ignia vs MFP") converts
 * 3-5x better than top-of-funnel queries, but only if the page reads
 * like an actual comparison rather than a one-sided pitch — Google's
 * helpful-content signals down-rank obvious puff and visitors bounce.
 *
 * Each row in `rows` is a single feature category with a short verdict
 * for both sides. `winner` decides which column gets the highlight.
 *
 * Every competitor figure must be in docs/research/competitive-feature-scan.md
 * (its 2026-11-19 addendum wins where the two differ). A figure that is not
 * there is softened or dropped, never estimated. English copy is US spelling
 * with curly quotes; "14‑day" carries a non-breaking hyphen (U+2011) and
 * "14 días" a non-breaking space so the number never wraps away from its unit.
 * The measured-maintenance concept has one label in both languages:
 * "Measured maintenance (adaptive TDEE)" / "Mantenimiento medido (TDEE adaptativo)".
 */

import type { VsSlug } from '../../seo/seo-routes';

export type Verdict = 'us' | 'them' | 'tie';

export interface VsRow {
  /** Short feature label, sentence case. */
  feature: string;
  /** What Ignia does. Ideally one sentence. */
  us: string;
  /** What the competitor does. Same constraint — keep it sharp. */
  them: string;
  winner: Verdict;
  /** A few words for the "how Ignia differs" strip under the standfirst.
   *  The strip shows the first three rows Ignia wins, so those rows carry
   *  one (it falls back to `us` when absent). */
  highlight?: string;
}

export interface VsProfile {
  /** URL slug. The published set lives in `VS_PAGES`
   *  (src/app/seo/seo-routes.ts), which is also what the prerenderer and the
   *  sitemap enumerate — typing it as that union means a profile whose slug
   *  is not published is a compile error, and prerender-seo.mjs throws on the
   *  mirror case (a published slug with no profile here). The "keep them in
   *  sync" comment those two used to carry is now the type system's job. */
  slug: VsSlug;
  /** Display name of the competitor (e.g. "MyFitnessPal"). */
  name: string;
  /** Short tagline — used in the sub-head. */
  tagline: string;
  /** What the app is known for, in a few words: the reason line on its
   *  "Other comparisons" link from the sibling pages. */
  short: string;
  /** One-paragraph honest framing — when their tool is the better pick. */
  honestSummary: string;
  /** The comparison rows. */
  rows: VsRow[];
  /** The Spanish copy of the text fields, rows in the same order
   *  (winners are not repeated: they come from `rows`). Rendered on
   *  `/es/vs/*` and written into those pages' no-JS fallback. */
  es: VsCopy;
}

export interface VsCopy {
  tagline: string;
  short: string;
  honestSummary: string;
  rows: ReadonlyArray<Pick<VsRow, 'feature' | 'us' | 'them' | 'highlight'>>;
}

const MM_EN = 'Measured maintenance (adaptive TDEE)';
const MM_ES = 'Mantenimiento medido (TDEE adaptativo)';

export const VS_PROFILES: VsProfile[] = [
  {
    slug: 'myfitnesspal',
    name: 'MyFitnessPal',
    tagline: 'The category default — and, as reported in March 2026, the buyer of Cal AI.',
    short: 'The biggest food database',
    honestSummary:
      'MyFitnessPal has the largest food database in the category: over 20 million foods, 68,500 brands, and meals from more than 380 restaurant chains. If you eat out constantly and want the deepest chain coverage that exists, MFP wins that outright and it is not close. In March 2026 it was reported to be buying Cal AI (we could not confirm the deal on either company’s own site), which would put the two best-known names in calorie tracking under one roof. The trade-offs are price and connectivity: Premium runs about $80/yr, barcode scanning sits behind it, and by their own documentation the food database is unavailable when your phone is offline.',
    rows: [
      { feature: 'Price', us: 'Free: every feature, no ads, no subscription.', them: 'Free tier with ads; Premium is about $80/yr.', winner: 'us', highlight: 'Free: every feature' },
      { feature: 'Food database', us: 'USDA food data built into the app, plus Open Food Facts for branded items.', them: '20M+ foods, 68,500 brands, 380+ restaurant chains. The biggest there is.', winner: 'them' },
      { feature: 'Offline logging', us: 'Search and log with no signal; anything you log syncs when you’re back online.', them: 'Their help center: “you will not be able to access the food database” without internet.', winner: 'us', highlight: 'Logs with no signal' },
      { feature: 'Barcode scanning', us: 'Included, free.', them: 'Premium.', winner: 'us', highlight: 'Barcode scanning, free' },
      { feature: MM_EN, us: 'After 14\u00a0days, switches from a formula estimate to maintenance measured from your own weight and intake trend.', them: 'Static target you adjust by hand when the scale stalls.', winner: 'us' },
      { feature: 'Photo to macros', us: 'AI photo scan, free: 3 scans a day.', them: 'Premium.', winner: 'us' },
      { feature: 'Privacy', us: 'No ads and no data sold.', them: 'Private-equity owned, ad-supported free tier.', winner: 'us' },
    ],
    es: {
      tagline: 'La opción de siempre en la categoría y, según se reportó en marzo de 2026, la compradora de Cal AI.',
      short: 'La base de datos más grande',
      honestSummary:
        'MyFitnessPal tiene la base de datos de alimentos más grande de la categoría: más de 20 millones de alimentos, 68,500 marcas y comidas de más de 380 cadenas de restaurantes. Si comes fuera todo el tiempo y quieres la cobertura de cadenas más completa que existe, MFP gana sin discusión. En marzo de 2026 se reportó que estaba comprando Cal AI (no pudimos confirmarlo en la página de ninguna de las dos compañías), lo que pondría los dos nombres más conocidos del conteo de calorías bajo un mismo techo. Lo que pierdes es precio y conexión: Premium cuesta unos $80 al año, el escáner de códigos de barras está detrás de ese pago y, según su propia documentación, la base de datos no está disponible cuando tu teléfono está sin internet.',
      rows: [
        { feature: 'Precio', us: 'Gratis: todas las funciones, sin anuncios, sin suscripción.', them: 'Versión gratis con anuncios; Premium cuesta unos $80 al año.', highlight: 'Gratis: todas las funciones' },
        { feature: 'Base de datos de alimentos', us: 'Los datos de alimentos del USDA vienen dentro de la app, más Open Food Facts para productos de marca.', them: 'Más de 20 millones de alimentos, 68,500 marcas y más de 380 cadenas de restaurantes. La más grande que hay.' },
        { feature: 'Registro sin internet', us: 'Busca y registra sin señal; lo que registres se sincroniza cuando vuelvas a tener conexión.', them: 'Su centro de ayuda: sin internet “no podrás acceder a la base de datos de alimentos”.', highlight: 'Registra sin señal' },
        { feature: 'Escáner de códigos de barras', us: 'Incluido, gratis.', them: 'Premium.', highlight: 'Escáner de códigos, gratis' },
        { feature: MM_ES, us: 'A los 14\u00a0días cambia de un estimado por fórmula a un mantenimiento medido con la tendencia de tu peso y lo que comes.', them: 'Meta fija que ajustas a mano cuando la pesa se estanca.' },
        { feature: 'Foto a macros', us: 'Escaneo de fotos con IA, gratis: 3 escaneos al día.', them: 'Premium.' },
        { feature: 'Privacidad', us: 'Sin anuncios y sin vender datos.', them: 'Propiedad de un fondo de capital privado, con versión gratis financiada por anuncios.' },
      ],
    },
  },
  {
    slug: 'loseit',
    name: 'Lose It!',
    tagline: 'Simpler than MyFitnessPal, focused squarely on weight loss.',
    short: 'Weight loss first',
    honestSummary:
      'Lose It! is what MyFitnessPal would be if it had been redesigned this decade — a focused, weight-loss-first app with a genuinely polished interface and a curated food database. If a single clear weight-loss flow is what you want, it is a good app. Ignia differs in scope rather than quality: it adds a training log, a fasting timer and measured maintenance, and charges nothing for any of it.',
    rows: [
      { feature: 'Price', us: 'Free, no ads.', them: 'Free with ads; Premium is a paid subscription.', winner: 'us', highlight: 'Free, no ads' },
      { feature: 'Food database', us: 'USDA food data built in, plus Open Food Facts.', them: 'Curated and tidier than MFP’s, with a recipe builder.', winner: 'them' },
      { feature: 'Offline logging', us: 'Works with no signal; what you log syncs when you’re back online.', them: 'Requires a connection for database lookups.', winner: 'us', highlight: 'Logs with no signal' },
      { feature: MM_EN, us: 'Maintenance measured from your 14\u2011day weight and intake trend.', them: 'Static target, adjusted manually.', winner: 'us', highlight: 'Maintenance measured from your trend' },
      { feature: 'Strength training', us: 'A real training tab: templates, sets, reps in reserve (RIR), automatic progression.', them: 'Exercise calories, not a training log.', winner: 'us' },
      { feature: 'Fasting timer', us: 'Included, free.', them: 'Not offered.', winner: 'us' },
    ],
    es: {
      tagline: 'Más sencilla que MyFitnessPal y enfocada de lleno en bajar de peso.',
      short: 'Enfocada en bajar de peso',
      honestSummary:
        'Lose It! es lo que sería MyFitnessPal si lo hubieran rediseñado esta década: una app enfocada primero en bajar de peso, con una interfaz pulida de verdad y una base de datos revisada a mano. Si lo que quieres es un solo flujo claro para bajar de peso, es una buena app. Ignia se diferencia en alcance, no en calidad: suma un registro de entrenamiento, un cronómetro de ayuno y el mantenimiento medido, y no cobra nada por ninguno.',
      rows: [
        { feature: 'Precio', us: 'Gratis, sin anuncios.', them: 'Gratis con anuncios; Premium es una suscripción pagada.', highlight: 'Gratis, sin anuncios' },
        { feature: 'Base de datos de alimentos', us: 'Datos de alimentos del USDA dentro de la app, más Open Food Facts.', them: 'Revisada a mano y más ordenada que la de MFP, con creador de recetas.' },
        { feature: 'Registro sin internet', us: 'Funciona sin señal; lo que registres se sincroniza cuando vuelvas a tener conexión.', them: 'Necesita conexión para buscar en la base de datos.', highlight: 'Registra sin señal' },
        { feature: MM_ES, us: 'Mantenimiento medido con la tendencia de 14\u00a0días de tu peso y lo que comes.', them: 'Meta fija que se ajusta a mano.', highlight: 'Mantenimiento medido con tu tendencia' },
        { feature: 'Entrenamiento de fuerza', us: 'Una pestaña de entrenamiento de verdad: plantillas, series, repeticiones en reserva (RIR) y progresión automática.', them: 'Calorías de ejercicio, no un registro de entrenamiento.' },
        { feature: 'Cronómetro de ayuno', us: 'Incluido, gratis.', them: 'No lo ofrece.' },
      ],
    },
  },
  {
    slug: 'cronometer',
    name: 'Cronometer',
    tagline: 'The micronutrient nerd’s tracker.',
    short: 'Micronutrient detail',
    honestSummary:
      'Cronometer is the gold standard if you care about micronutrients — vitamins, minerals, omega ratios, fiber — tracking roughly 84 nutrients per food from USDA and NCCDB data. If you want a complete nutritional picture, including for clinical reasons, Cronometer is the right tool and Ignia is not trying to be. Ignia deliberately leaves micros out so the daily flow stays fast. One difference is worth knowing because it is structural rather than a missing feature: Cronometer licenses its databases, and those license terms do not permit storing them on your device, so it has no offline mode. Ignia bundles public-domain USDA data, which is exactly why it can work with no signal.',
    rows: [
      { feature: 'Price', us: 'Free, no ads.', them: 'Free tier available; Gold is about $60/yr.', winner: 'us', highlight: 'Free, no ads' },
      { feature: 'Micronutrients', us: 'Not tracked. Out of scope on purpose.', them: 'About 84 nutrients per entry. Best in the category.', winner: 'them' },
      { feature: 'Offline logging', us: 'Search and log with no signal: the food data comes inside the app.', them: 'No offline mode. Their database licenses do not allow on-device storage.', winner: 'us', highlight: 'Logs with no signal' },
      { feature: MM_EN, us: 'Maintenance measured from your own 14\u2011day trend.', them: 'Formula-based target that does not recalibrate on its own.', winner: 'us', highlight: 'Maintenance measured from your trend' },
      { feature: 'Fasting timer', us: 'Included, free.', them: 'Gold.', winner: 'us' },
      { feature: 'Strength training', us: 'Templates, sets, reps in reserve (RIR) and automatic progression in the app.', them: 'Exercise entries, not a training log.', winner: 'us' },
    ],
    es: {
      tagline: 'La app de los fanáticos de los micronutrientes.',
      short: 'Detalle de micronutrientes',
      honestSummary:
        'Cronometer es la referencia si te importan los micronutrientes (vitaminas, minerales, proporciones de omega, fibra): sigue unos 84 nutrientes por alimento con datos de USDA y NCCDB. Si quieres el cuadro nutricional completo, incluso por razones clínicas, Cronometer es la herramienta correcta e Ignia no intenta serlo. Ignia deja los micros fuera a propósito para que el día a día sea rápido. Hay una diferencia que conviene conocer, porque es estructural y no una función que falta: Cronometer usa bases de datos con licencia, y esas licencias no permiten guardarlas en tu teléfono, así que no tiene modo sin internet. Ignia incluye datos de USDA de dominio público, y por eso mismo funciona sin señal.',
      rows: [
        { feature: 'Precio', us: 'Gratis, sin anuncios.', them: 'Tiene versión gratis; Gold cuesta unos $60 al año.', highlight: 'Gratis, sin anuncios' },
        { feature: 'Micronutrientes', us: 'No los sigue. Fuera de alcance a propósito.', them: 'Unos 84 nutrientes por entrada. Lo mejor de la categoría.' },
        { feature: 'Registro sin internet', us: 'Busca y registra sin señal: los datos de alimentos vienen dentro de la app.', them: 'No tiene modo sin internet. Sus licencias no permiten guardar la base de datos en el teléfono.', highlight: 'Registra sin señal' },
        { feature: MM_ES, us: 'Mantenimiento medido con tu propia tendencia de 14\u00a0días.', them: 'Meta por fórmula que no se recalibra sola.', highlight: 'Mantenimiento medido con tu tendencia' },
        { feature: 'Cronómetro de ayuno', us: 'Incluido, gratis.', them: 'Gold.' },
        { feature: 'Entrenamiento de fuerza', us: 'Plantillas, series, repeticiones en reserva (RIR) y progresión automática en la app.', them: 'Entradas de ejercicio, no un registro de entrenamiento.' },
      ],
    },
  },
  {
    slug: 'macrofactor',
    name: 'MacroFactor',
    tagline: 'The leading paid app for measured maintenance (adaptive TDEE).',
    short: 'Measured maintenance, paid',
    honestSummary:
      'MacroFactor is the closest thing to a direct competitor on measured maintenance (adaptive TDEE). Built by the Stronger By Science team, its algorithm is the most rigorous in the category and it is widely considered the best paid coaching app for serious lifters. If you want the most sophisticated version of this one idea and are happy to pay for it, buy MacroFactor — it is genuinely excellent. The differences are price and breadth: it costs about $72 a year with no free tier beyond a 7\u2011day trial, its photo logging sits inside that subscription, and it has no offline use or fasting timer.',
    rows: [
      { feature: 'Price', us: 'Free.', them: 'About $72/yr. No free tier — a 7\u2011day trial, then it is paid.', winner: 'us', highlight: 'Free, no subscription' },
      { feature: MM_EN, us: 'Maintenance measured from your 14\u2011day weight and intake trend.', them: 'Best in class. Built by exercise scientists; recalibrates every week.', winner: 'them' },
      { feature: 'Offline logging', us: 'Search and log with no signal.', them: 'Requires a connection.', winner: 'us', highlight: 'Logs with no signal' },
      { feature: 'Photo to macros', us: 'AI photo scan, free: 3 scans a day.', them: 'Offered (Snap), inside the paid subscription.', winner: 'us', highlight: 'AI photo scan, free (3 a day)' },
      { feature: 'No-signup calculator', us: 'Yes — the calculator gives you a starting target with no account.', them: 'No.', winner: 'us' },
      { feature: 'Coaching', us: 'A coach that answers from your own log; no article library.', them: 'In-app expert articles plus algorithmic feedback.', winner: 'them' },
    ],
    es: {
      tagline: 'La app pagada líder en mantenimiento medido (TDEE adaptativo).',
      short: 'Mantenimiento medido, pagado',
      honestSummary:
        'MacroFactor es lo más parecido a un competidor directo en mantenimiento medido (TDEE adaptativo). Lo creó el equipo de Stronger By Science, su algoritmo es el más riguroso de la categoría y muchos lo consideran la mejor app pagada de asesoría nutricional para quienes entrenan en serio. Si quieres la versión más sofisticada de esta idea y no te molesta pagar, compra MacroFactor: es excelente de verdad. Las diferencias son precio y alcance: cuesta unos $72 al año sin versión gratis más allá de una prueba de 7\u00a0días, el registro con foto está dentro de esa suscripción y no funciona sin internet ni tiene cronómetro de ayuno.',
      rows: [
        { feature: 'Precio', us: 'Gratis.', them: 'Unos $72 al año. Sin versión gratis: una prueba de 7\u00a0días y luego pagas.', highlight: 'Gratis, sin suscripción' },
        { feature: MM_ES, us: 'Mantenimiento medido con la tendencia de 14\u00a0días de tu peso y lo que comes.', them: 'Lo mejor de la categoría. Creado por científicos del ejercicio; se recalibra cada semana.' },
        { feature: 'Registro sin internet', us: 'Busca y registra sin señal.', them: 'Necesita conexión.', highlight: 'Registra sin señal' },
        { feature: 'Foto a macros', us: 'Escaneo de fotos con IA, gratis: 3 escaneos al día.', them: 'Lo ofrece (Snap), dentro de la suscripción pagada.', highlight: 'Escaneo de fotos con IA, gratis (3 al día)' },
        { feature: 'Calculadora sin registro', us: 'Sí: la calculadora te da una meta inicial sin crear cuenta.', them: 'No.' },
        { feature: 'Guía y asesoría', us: 'Un asesor que responde a partir de tu propio registro; no hay biblioteca de artículos.', them: 'Artículos de expertos en la app y recomendaciones del algoritmo.' },
      ],
    },
  },
  {
    slug: 'calai',
    name: 'Cal AI',
    tagline: 'The viral photo tracker that made one feature famous — reported in March 2026 to be joining MyFitnessPal.',
    short: 'Photo-first logging',
    honestSummary:
      'Cal AI made photo-based logging mainstream and its recognition is still the best in the category — that is the one thing it set out to do, and it does it well. In March 2026 MyFitnessPal was reported to be buying it (not confirmed on either company’s own site). If photo-only logging is the whole of what you want, it is a good app. Ignia ships photo scanning too, free, but treats it as one way in among several rather than the entire product.',
    rows: [
      { feature: 'Price', us: 'Free.', them: 'Its store listing says scan results require a subscription.', winner: 'us', highlight: 'Free, no subscription' },
      { feature: 'Photo macro recognition', us: 'AI photo scan, free, 3 scans a day.', them: 'Best in class — the single feature they specialized in.', winner: 'them' },
      { feature: 'Offline logging', us: 'Works with no signal; what you log syncs when you’re back online.', them: 'Photo recognition runs on their servers, so it needs a connection.', winner: 'us', highlight: 'Logs with no signal' },
      { feature: MM_EN, us: 'Maintenance measured from your 14\u2011day trend.', them: 'Static targets.', winner: 'us', highlight: 'Maintenance measured from your trend' },
      { feature: 'Strength training', us: 'Templates, sets, reps in reserve (RIR), automatic progression.', them: 'Not offered.', winner: 'us' },
      { feature: 'Independence', us: 'Independent, free, no ads, no data sold.', them: 'Reported in March 2026 to be selling to MyFitnessPal; not confirmed on either company’s site.', winner: 'us' },
    ],
    es: {
      tagline: 'La app viral de fotos que hizo famosa una sola función; en marzo de 2026 se reportó su venta a MyFitnessPal.',
      short: 'Todo con fotos',
      honestSummary:
        'Cal AI popularizó el registro con fotos y su reconocimiento sigue siendo el mejor de la categoría: es lo único que se propuso hacer, y lo hace bien. En marzo de 2026 se reportó que MyFitnessPal la estaba comprando (no está confirmado en la página de ninguna de las dos compañías). Si registrar solo con fotos es todo lo que quieres, es una buena app. Ignia también tiene escaneo con foto, gratis, pero lo trata como una forma más de registrar entre varias, no como el producto entero.',
      rows: [
        { feature: 'Precio', us: 'Gratis.', them: 'Su página en la tienda dice que los resultados del escaneo requieren suscripción.', highlight: 'Gratis, sin suscripción' },
        { feature: 'Reconocimiento de macros por foto', us: 'Escaneo de fotos con IA, gratis, 3 escaneos al día.', them: 'Lo mejor de la categoría: la única función en la que se especializaron.' },
        { feature: 'Registro sin internet', us: 'Funciona sin señal; lo que registres se sincroniza cuando vuelvas a tener conexión.', them: 'El reconocimiento de fotos corre en sus servidores, así que necesita conexión.', highlight: 'Registra sin señal' },
        { feature: MM_ES, us: 'Mantenimiento medido con tu tendencia de 14\u00a0días.', them: 'Metas fijas.', highlight: 'Mantenimiento medido con tu tendencia' },
        { feature: 'Entrenamiento de fuerza', us: 'Plantillas, series, repeticiones en reserva (RIR) y progresión automática.', them: 'No lo ofrece.' },
        { feature: 'Independencia', us: 'Independiente, gratis, sin anuncios y sin vender datos.', them: 'En marzo de 2026 se reportó su venta a MyFitnessPal; no está confirmada en la página de ninguna de las dos.' },
      ],
    },
  },
];

/** The profile with its text in `lang` ('es-PR' → the `es` copy). */
export function localizeVs(p: VsProfile, lang: string): VsProfile {
  if (!lang.startsWith('es')) return p;
  return {
    ...p,
    tagline: p.es.tagline,
    short: p.es.short,
    honestSummary: p.es.honestSummary,
    rows: p.rows.map((r, i) => ({ ...r, ...p.es.rows[i] })),
  };
}

export function vsProfileFor(slug: string): VsProfile | null {
  return VS_PROFILES.find((p) => p.slug === slug) ?? null;
}
