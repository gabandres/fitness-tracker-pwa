/**
 * Comparison-page data. Each entry powers /vs/<slug>. Honesty is the
 * brand here: comparison-intent traffic ("Ignia vs MFP") converts
 * 3-5x better than top-of-funnel queries, but only if the page reads
 * like an actual comparison rather than a one-sided pitch — Google's
 * helpful-content signals down-rank obvious puff and visitors bounce.
 *
 * Each row in `rows` is a single feature category with a short verdict
 * for both sides. `winner` decides which column gets the highlight.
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
  /** One-paragraph honest framing — when their tool is the better pick. */
  honestSummary: string;
  /** The comparison rows. */
  rows: VsRow[];
  /** The Spanish copy of the three text fields, rows in the same order
   *  (winners are not repeated: they come from `rows`). Rendered on
   *  `/es/vs/*` and written into those pages' no-JS fallback. */
  es: VsCopy;
}

export interface VsCopy {
  tagline: string;
  honestSummary: string;
  rows: ReadonlyArray<Pick<VsRow, 'feature' | 'us' | 'them'>>;
}

export const VS_PROFILES: VsProfile[] = [
  {
    slug: 'myfitnesspal',
    name: 'MyFitnessPal',
    tagline: 'The category default — and, since 2025, the owner of Cal AI.',
    honestSummary:
      'MyFitnessPal has the largest food database in the category: over 20 million foods, 68,500 brands, and meals from more than 380 restaurant chains. If you eat out constantly and want the deepest chain coverage that exists, MFP wins that outright and it is not close. It also acquired Cal AI in December 2025, so the two best-known names in calorie tracking are now one company. The trade-offs are price and connectivity: Premium runs about $80/yr, barcode scanning sits behind it, and by their own documentation the food database is unavailable when your phone is offline.',
    rows: [
      { feature: 'Price', us: 'Free. All of it. No ads, no subscription, nothing held back.', them: 'Free tier with ads; Premium is about $80/yr.', winner: 'us' },
      { feature: 'Food database', us: 'USDA and FNDDS bundled into the app, plus Open Food Facts for branded items.', them: '20M+ foods, 68,500 brands, 380+ restaurant chains. The biggest there is.', winner: 'them' },
      { feature: 'Offline logging', us: 'Search and log with no connection. Your day is cached and writes queue durably until you reconnect.', them: 'Their help centre: "you will not be able to access the food database" without internet.', winner: 'us' },
      { feature: 'Barcode scanning', us: 'Included, free.', them: 'Premium.', winner: 'us' },
      { feature: 'Adaptive TDEE', us: 'After 14 days, switches from a formula estimate to a maintenance figure measured from your own weight and intake trend.', them: 'Static target you adjust by hand when the scale stalls.', winner: 'us' },
      { feature: 'Photo to macros', us: 'Included, free — 3 scans a day.', them: 'Premium.', winner: 'us' },
      { feature: 'Privacy', us: 'No ads and no data sold.', them: 'Private-equity owned, ad-supported free tier.', winner: 'us' },
    ],
    es: {
      tagline: 'La opción de siempre en la categoría y, desde 2025, la dueña de Cal AI.',
      honestSummary:
        'MyFitnessPal tiene la base de datos de alimentos más grande de la categoría: más de 20 millones de alimentos, 68,500 marcas y comidas de más de 380 cadenas de restaurantes. Si comes fuera todo el tiempo y quieres la cobertura de cadenas más completa que existe, MFP gana sin discusión. Además compró Cal AI en diciembre de 2025, así que los dos nombres más conocidos del conteo de calorías ahora son una sola compañía. Lo que pierdes es precio y conexión: Premium cuesta unos $80 al año, el escáner de códigos de barras está detrás de ese pago y, según su propia documentación, la base de datos no está disponible cuando tu teléfono está sin internet.',
      rows: [
        { feature: 'Precio', us: 'Gratis. Todo. Sin anuncios, sin suscripción, sin nada guardado.', them: 'Versión gratis con anuncios; Premium cuesta unos $80 al año.' },
        { feature: 'Base de datos de alimentos', us: 'USDA y FNDDS incluidas en la app, más Open Food Facts para productos de marca.', them: 'Más de 20 millones de alimentos, 68,500 marcas y más de 380 cadenas de restaurantes. La más grande que hay.' },
        { feature: 'Registro sin internet', us: 'Busca y registra sin conexión. Tu día queda guardado y los cambios esperan en fila hasta que vuelvas a conectarte.', them: 'Su centro de ayuda: sin internet “no podrás acceder a la base de datos de alimentos”.' },
        { feature: 'Escáner de códigos de barras', us: 'Incluido, gratis.', them: 'Premium.' },
        { feature: 'TDEE adaptativo', us: 'A los 14 días cambia de un estimado por fórmula a un mantenimiento medido con la tendencia de tu peso y lo que comes.', them: 'Meta fija que ajustas a mano cuando la pesa se estanca.' },
        { feature: 'Foto a macros', us: 'Incluido, gratis: 3 escaneos al día.', them: 'Premium.' },
        { feature: 'Privacidad', us: 'Sin anuncios y sin vender datos.', them: 'Propiedad de un fondo de capital privado, con versión gratis financiada por anuncios.' },
      ],
    },
  },
  {
    slug: 'loseit',
    name: 'Lose It!',
    tagline: 'Cleaner than MyFitnessPal, focused squarely on weight loss.',
    honestSummary:
      'Lose It! is what MyFitnessPal would be if it had been redesigned this decade — a focused, weight-loss-first app with a genuinely polished interface and a curated food database. If a single clear weight-loss flow is what you want, it is a good app. Ignia differs in scope rather than quality: it adds a training log, a fasting timer and adaptive maintenance calories, and charges nothing for any of it.',
    rows: [
      { feature: 'Price', us: 'Free, no ads.', them: 'Free with ads; Premium about $40/yr.', winner: 'us' },
      { feature: 'Food database', us: 'USDA and FNDDS bundled, plus Open Food Facts.', them: 'Curated and cleaner than MFP, with a recipe builder.', winner: 'them' },
      { feature: 'Offline logging', us: 'Full — cached day, durable write queue.', them: 'Requires a connection for database lookups.', winner: 'us' },
      { feature: 'Adaptive TDEE', us: 'Maintenance measured from your 14-day weight and intake trend.', them: 'Static target, adjusted manually.', winner: 'us' },
      { feature: 'Strength training', us: 'A real training tab — templates, sets, RIR, auto-progression.', them: 'Exercise calories, not a training log.', winner: 'us' },
      { feature: 'Fasting timer', us: 'Included, free.', them: 'Not offered.', winner: 'us' },
    ],
    es: {
      tagline: 'Más limpia que MyFitnessPal y enfocada de lleno en bajar de peso.',
      honestSummary:
        'Lose It! es lo que sería MyFitnessPal si lo hubieran rediseñado esta década: una app enfocada primero en bajar de peso, con una interfaz pulida de verdad y una base de datos curada. Si lo que quieres es un solo flujo claro para bajar de peso, es una buena app. Ignia se diferencia en alcance, no en calidad: suma un registro de entrenamiento, un cronómetro de ayuno y calorías de mantenimiento adaptativas, y no cobra nada por ninguna.',
      rows: [
        { feature: 'Precio', us: 'Gratis, sin anuncios.', them: 'Gratis con anuncios; Premium cuesta unos $40 al año.' },
        { feature: 'Base de datos de alimentos', us: 'USDA y FNDDS incluidas, más Open Food Facts.', them: 'Curada y más limpia que la de MFP, con creador de recetas.' },
        { feature: 'Registro sin internet', us: 'Completo: tu día guardado y los cambios en fila.', them: 'Necesita conexión para buscar en la base de datos.' },
        { feature: 'TDEE adaptativo', us: 'Mantenimiento medido con la tendencia de 14 días de tu peso y lo que comes.', them: 'Meta fija que se ajusta a mano.' },
        { feature: 'Entrenamiento de fuerza', us: 'Una pestaña de entrenamiento de verdad: plantillas, series, RIR y progresión automática.', them: 'Calorías de ejercicio, no un registro de entrenamiento.' },
        { feature: 'Cronómetro de ayuno', us: 'Incluido, gratis.', them: 'No lo ofrece.' },
      ],
    },
  },
  {
    slug: 'cronometer',
    name: 'Cronometer',
    tagline: 'The micronutrient nerd\'s tracker.',
    honestSummary:
      'Cronometer is the gold standard if you care about micronutrients — vitamins, minerals, omega ratios, fibre — tracking roughly 84 nutrients per food from USDA and NCCDB data. If you want a complete nutritional picture, including for clinical reasons, Cronometer is the right tool and Ignia is not trying to be. Ignia deliberately leaves micros out so the daily flow stays fast. One difference is worth knowing because it is structural rather than a missing feature: Cronometer licenses its databases, and those licence terms do not permit storing them on your device, so it has no offline mode. Ignia bundles public-domain USDA data, which is exactly why it can work with no signal.',
    rows: [
      { feature: 'Price', us: 'Free, no ads.', them: 'Free tier available; Gold is about $60/yr.', winner: 'us' },
      { feature: 'Micronutrients', us: 'Not tracked. Out of scope on purpose.', them: 'About 84 nutrients per entry. Best in the category.', winner: 'them' },
      { feature: 'Offline logging', us: 'Search and log with no connection — the food data ships inside the app.', them: 'No offline mode. Their database licences do not allow on-device storage.', winner: 'us' },
      { feature: 'Adaptive TDEE', us: 'Maintenance measured from your own 14-day trend.', them: 'Formula-based target that does not recalibrate on its own.', winner: 'us' },
      { feature: 'Fasting timer', us: 'Included, free.', them: 'Gold.', winner: 'us' },
      { feature: 'Strength training', us: 'Templates, sets, RIR and auto-progression in the app.', them: 'Exercise entries, not a training log.', winner: 'us' },
    ],
    es: {
      tagline: 'La app de los fanáticos de los micronutrientes.',
      honestSummary:
        'Cronometer es la referencia si te importan los micronutrientes (vitaminas, minerales, proporciones de omega, fibra): sigue unos 84 nutrientes por alimento con datos de USDA y NCCDB. Si quieres el cuadro nutricional completo, incluso por razones clínicas, Cronometer es la herramienta correcta e Ignia no intenta serlo. Ignia deja los micros fuera a propósito para que el día a día sea rápido. Hay una diferencia que vale la pena saber porque es de estructura y no una función que falta: Cronometer usa bases de datos con licencia, y esas licencias no permiten guardarlas en tu teléfono, así que no tiene modo sin internet. Ignia incluye datos de USDA de dominio público, y por eso mismo funciona sin señal.',
      rows: [
        { feature: 'Precio', us: 'Gratis, sin anuncios.', them: 'Tiene versión gratis; Gold cuesta unos $60 al año.' },
        { feature: 'Micronutrientes', us: 'No los sigue. Fuera de alcance a propósito.', them: 'Unos 84 nutrientes por entrada. Lo mejor de la categoría.' },
        { feature: 'Registro sin internet', us: 'Busca y registra sin conexión: los datos de alimentos vienen dentro de la app.', them: 'No tiene modo sin internet. Sus licencias no permiten guardar la base de datos en el teléfono.' },
        { feature: 'TDEE adaptativo', us: 'Mantenimiento medido con tu propia tendencia de 14 días.', them: 'Meta por fórmula que no se recalibra sola.' },
        { feature: 'Cronómetro de ayuno', us: 'Incluido, gratis.', them: 'Gold.' },
        { feature: 'Entrenamiento de fuerza', us: 'Plantillas, series, RIR y progresión automática en la app.', them: 'Entradas de ejercicio, no un registro de entrenamiento.' },
      ],
    },
  },
  {
    slug: 'macrofactor',
    name: 'MacroFactor',
    tagline: 'The most accurate adaptive TDEE on the market — and they charge for it.',
    honestSummary:
      'MacroFactor is the closest thing to a direct competitor on adaptive TDEE. Built by the Stronger By Science team, its algorithm is the most rigorous in the category and it is widely considered the best paid coaching app for serious lifters. If you want the most sophisticated version of this one idea and are happy to pay for it, buy MacroFactor — it is genuinely excellent. The differences are price and breadth: it costs about $72 a year with no free tier beyond a 7-day trial, its photo logging sits inside that subscription, and it has no offline use or fasting timer.',
    rows: [
      { feature: 'Price', us: 'Free.', them: 'About $72/yr. No free tier — a 7-day trial, then it is paid.', winner: 'us' },
      { feature: 'Adaptive TDEE algorithm', us: 'Maintenance measured from your 14-day weight and intake trend.', them: 'Best in class. Built by exercise scientists and continuously recalibrated.', winner: 'them' },
      { feature: 'Offline logging', us: 'Full — search and log with no connection.', them: 'Requires a connection.', winner: 'us' },
      { feature: 'Photo to macros', us: 'Included, free — 3 scans a day.', them: 'Offered (Snap), inside the paid subscription.', winner: 'us' },
      { feature: 'No-signup calculator', us: 'Yes — the calculator gives you a starting target with no account.', them: 'No.', winner: 'us' },
      { feature: 'Coaching content', us: 'Targets adapt on their own; no written coaching.', them: 'In-app expert articles plus algorithmic feedback.', winner: 'them' },
    ],
    es: {
      tagline: 'El TDEE adaptativo más preciso del mercado, y cobran por él.',
      honestSummary:
        'MacroFactor es lo más parecido a un competidor directo en TDEE adaptativo. Lo creó el equipo de Stronger By Science, su algoritmo es el más riguroso de la categoría y muchos lo consideran la mejor app pagada de coaching para quienes entrenan en serio. Si quieres la versión más sofisticada de esta idea y no te molesta pagar, compra MacroFactor: es excelente de verdad. Las diferencias son precio y alcance: cuesta unos $72 al año sin versión gratis más allá de una prueba de 7 días, el registro con foto está dentro de esa suscripción y no funciona sin internet ni tiene cronómetro de ayuno.',
      rows: [
        { feature: 'Precio', us: 'Gratis.', them: 'Unos $72 al año. Sin versión gratis: una prueba de 7 días y luego pagas.' },
        { feature: 'Algoritmo de TDEE adaptativo', us: 'Mantenimiento medido con la tendencia de 14 días de tu peso y lo que comes.', them: 'Lo mejor de la categoría. Creado por científicos del ejercicio y recalibrado todo el tiempo.' },
        { feature: 'Registro sin internet', us: 'Completo: busca y registra sin conexión.', them: 'Necesita conexión.' },
        { feature: 'Foto a macros', us: 'Incluido, gratis: 3 escaneos al día.', them: 'Lo ofrece (Snap), dentro de la suscripción pagada.' },
        { feature: 'Calculadora sin registro', us: 'Sí: la calculadora te da una meta inicial sin crear cuenta.', them: 'No.' },
        { feature: 'Contenido de coaching', us: 'Las metas se ajustan solas; no hay artículos de coaching.', them: 'Artículos de expertos en la app y recomendaciones del algoritmo.' },
      ],
    },
  },
  {
    slug: 'calai',
    name: 'Cal AI',
    tagline: 'The viral photo tracker that made one feature famous — now owned by MyFitnessPal.',
    honestSummary:
      'Cal AI made photo-based logging mainstream and its recognition is still the best in the category — that is the one thing it set out to do and it did it well enough to reach 15 million downloads in under two years. MyFitnessPal acquired it in December 2025, and it now runs against MFP\'s 20-million-food database. If photo-only logging is the whole of what you want, it is a good app. Ignia ships photo scanning too, free, but treats it as one way in among several rather than the entire product.',
    rows: [
      { feature: 'Price', us: 'Free.', them: 'Limited free scans, then subscription.', winner: 'us' },
      { feature: 'Photo macro recognition', us: 'Gemini-backed, free, 3 scans a day.', them: 'Best in class — the single feature they specialised in.', winner: 'them' },
      { feature: 'Offline logging', us: 'Full — cached day, durable write queue.', them: 'Photo recognition runs server-side, so it needs a connection.', winner: 'us' },
      { feature: 'Adaptive TDEE', us: 'Maintenance measured from your 14-day trend.', them: 'Static targets.', winner: 'us' },
      { feature: 'Strength training', us: 'Templates, sets, RIR, auto-progression.', them: 'Not offered.', winner: 'us' },
      { feature: 'Independence', us: 'Independent, free, no ads, no data sold.', them: 'Owned by MyFitnessPal since December 2025.', winner: 'us' },
    ],
    es: {
      tagline: 'La app viral de fotos que hizo famosa una sola función, ahora de MyFitnessPal.',
      honestSummary:
        'Cal AI popularizó el registro con fotos y su reconocimiento sigue siendo el mejor de la categoría: es lo único que se propuso hacer y lo hizo tan bien que llegó a 15 millones de descargas en menos de dos años. MyFitnessPal la compró en diciembre de 2025 y ahora funciona con la base de datos de 20 millones de alimentos de MFP. Si registrar solo con fotos es todo lo que quieres, es una buena app. Ignia también tiene escaneo con foto, gratis, pero lo trata como una forma más de registrar entre varias, no como el producto entero.',
      rows: [
        { feature: 'Precio', us: 'Gratis.', them: 'Algunos escaneos gratis y luego suscripción.' },
        { feature: 'Reconocimiento de macros por foto', us: 'Con Gemini, gratis, 3 escaneos al día.', them: 'Lo mejor de la categoría: la única función en la que se especializaron.' },
        { feature: 'Registro sin internet', us: 'Completo: tu día guardado y los cambios en fila.', them: 'El reconocimiento de fotos corre en sus servidores, así que necesita conexión.' },
        { feature: 'TDEE adaptativo', us: 'Mantenimiento medido con tu tendencia de 14 días.', them: 'Metas fijas.' },
        { feature: 'Entrenamiento de fuerza', us: 'Plantillas, series, RIR y progresión automática.', them: 'No lo ofrece.' },
        { feature: 'Independencia', us: 'Independiente, gratis, sin anuncios y sin vender datos.', them: 'Propiedad de MyFitnessPal desde diciembre de 2025.' },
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
    honestSummary: p.es.honestSummary,
    rows: p.rows.map((r, i) => ({ ...r, ...p.es.rows[i] })),
  };
}

export function vsProfileFor(slug: string): VsProfile | null {
  return VS_PROFILES.find((p) => p.slug === slug) ?? null;
}
