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
 * Every competitor fact is either in docs/research/competitive-feature-scan.md
 * (its 2026-11-19 addendum wins where the two differ) or on a PRIMARY page
 * (the company's own site, help center, store listing or press release),
 * listed in the profile's `sources` with the date it was read (owner rule,
 * 2026-12-18). A fact with neither is dropped, never estimated or taken from
 * press coverage. The 2026-12-18 check of every row: docs/research/vs-sources-2026-12.md. English copy is US spelling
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
  /** Primary pages behind the competitor rows, shown under the table with
   *  the date they were read. */
  sources: ReadonlyArray<VsSource>;
  /** The Spanish copy of the text fields, rows in the same order
   *  (winners are not repeated: they come from `rows`). Rendered on
   *  `/es/vs/*` and written into those pages' no-JS fallback. */
  es: VsCopy;
}

export interface VsSource {
  /** What the page is, in both languages (e.g. "Help center: offline use"). */
  label: string;
  labelEs: string;
  url: string;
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
    tagline: 'MyFitnessPal is the category default.',
    short: 'A 20M+ food database',
    honestSummary:
      'MyFitnessPal has one of the largest food databases in the category: over 20 million foods, including restaurant dishes and menu items from popular restaurant brands. If you eat out constantly and want broad restaurant coverage, MFP is the stronger pick. The trade-offs are price and connectivity: Premium runs about $80/yr, barcode scanning sits behind it, and by its own help center you can’t access the food database when your phone is offline.',
    rows: [
      { feature: 'Price', us: 'Free: every feature, no ads, no subscription.', them: 'Free tier with ads; Premium is about $80/yr.', winner: 'us', highlight: 'Free: every feature' },
      { feature: 'Food database', us: 'USDA food data built into the app, plus Open Food Facts for branded items.', them: '20M+ foods, including restaurant dishes: one of the world’s largest, by its own description.', winner: 'them' },
      { feature: 'Offline logging', us: 'Search and log with no signal; anything you log syncs when you’re back online.', them: 'Its help center: with no internet, “You can’t access the food database.”', winner: 'us', highlight: 'Logs with no signal' },
      { feature: 'Barcode scanning', us: 'Included, free.', them: 'Premium.', winner: 'us', highlight: 'Free barcode scanning' },
      { feature: MM_EN, us: 'After 14\u00a0days, switches from a formula estimate to maintenance measured from your own weight and intake trend.', them: 'Formula target from your profile; it offers to recalculate after every 10 lb you record losing.', winner: 'us' },
      { feature: 'Photo scan', us: 'AI photo scan, free: 3 scans a day.', them: 'Premium.', winner: 'us' },
      { feature: 'Privacy', us: 'No ads and no data sold.', them: 'Ad-supported free tier; its App Store privacy label lists “Data Used to Track You” and “Third-Party Advertising.”', winner: 'us' },
    ],
    sources: [
      { label: 'Website', labelEs: 'Sitio web', url: 'https://www.myfitnesspal.com/' },
      { label: 'App Store listing and privacy label', labelEs: 'Página y etiqueta de privacidad en el App Store', url: 'https://apps.apple.com/us/app/myfitnesspal-calorie-counter/id341232718' },
      { label: 'Help center: using it without internet', labelEs: 'Centro de ayuda: uso sin internet', url: 'https://support.myfitnesspal.com/hc/en-us/articles/360032622851-Using-MyFitnessPal-without-an-internet-connection' },
      { label: 'Help center: updating your calorie goal', labelEs: 'Centro de ayuda: actualizar la meta de calorías', url: 'https://support.myfitnesspal.com/hc/en-us/articles/360032271472-How-to-force-your-calorie-goal-to-update' },
    ],
    es: {
      tagline: 'MyFitnessPal es la opción de siempre en la categoría.',
      short: 'Más de 20 millones de alimentos',
      honestSummary:
        'MyFitnessPal tiene una de las bases de datos de alimentos más grandes de la categoría: más de 20 millones de alimentos, incluidos platos de restaurantes y menús de cadenas populares. Si comes fuera todo el tiempo y quieres amplia cobertura de restaurantes, MFP es la mejor opción. Lo malo: el precio y la conexión. Premium cuesta unos $80 al año, el escáner de códigos de barras está detrás de ese pago y, según su propio centro de ayuda, sin internet no puedes acceder a la base de datos de alimentos.',
      rows: [
        { feature: 'Precio', us: 'Gratis: todas las funciones, sin anuncios, sin suscripción.', them: 'Versión gratis con anuncios; Premium cuesta unos $80 al año.', highlight: 'Gratis: todas las funciones' },
        { feature: 'Base de datos de alimentos', us: 'Los datos de alimentos del USDA vienen dentro de la app, más Open Food Facts para productos de marca.', them: 'Más de 20 millones de alimentos, incluidos platos de restaurantes: una de las más grandes del mundo, según la propia MFP.' },
        { feature: 'Registro sin internet', us: 'Busca y registra sin señal; lo que registres se sincroniza cuando vuelvas a tener conexión.', them: 'Su centro de ayuda dice que sin internet no puedes acceder a la base de datos de alimentos.', highlight: 'Registra sin señal' },
        { feature: 'Escáner de códigos de barras', us: 'Incluido, gratis.', them: 'Premium.', highlight: 'Escáner gratis' },
        { feature: MM_ES, us: 'A los 14\u00a0días cambia de un estimado por fórmula a un mantenimiento medido con la tendencia de tu peso y lo que comes.', them: 'Meta por fórmula a partir de tu perfil; ofrece recalcularla cada vez que registras 10 libras menos.' },
        { feature: 'Escaneo de fotos', us: 'Escaneo de fotos con IA, gratis: 3 escaneos al día.', them: 'Premium.' },
        { feature: 'Privacidad', us: 'Sin anuncios y sin vender datos.', them: 'Versión gratis con anuncios; su etiqueta de privacidad en el App Store incluye datos usados para rastrearte y para publicidad de terceros.' },
      ],
    },
  },
  {
    slug: 'loseit',
    name: 'Lose It!',
    tagline: 'Lose It! is simpler than MyFitnessPal and focused squarely on weight loss.',
    short: 'Weight loss first',
    honestSummary:
      'Lose It! is what MyFitnessPal would be if it had been redesigned this decade — a focused, weight-loss-first app with a genuinely polished interface and a large food database with team-verified entries. If a single clear weight-loss flow is what you want, it is a good app. Ignia differs in scope rather than quality: it adds a training log and measured maintenance, and gives away what Lose It! keeps in Premium, such as barcode scanning and the fasting timer.',
    rows: [
      { feature: 'Price', us: 'Free, no ads.', them: 'Free with ads; Premium is a paid subscription.', winner: 'us', highlight: 'Free, no ads' },
      { feature: 'Food database', us: 'USDA food data built in, plus Open Food Facts.', them: '56M+ items and recipes, with team-verified foods you can filter for, plus a recipe builder.', winner: 'them' },
      { feature: 'Barcode scanning', us: 'Included, free.', them: 'Premium.', winner: 'us', highlight: 'Free barcode scanning' },
      { feature: MM_EN, us: 'Maintenance measured from your 14\u2011day weight and intake trend.', them: 'Formula budget from your profile that adjusts as your recorded weight changes.', winner: 'us', highlight: 'From your own 14\u2011day trend' },
      { feature: 'Strength training', us: 'A real training tab: templates, sets, reps in reserve (RIR), automatic progression.', them: 'Exercise entries by name, duration and calories burned.', winner: 'us' },
      { feature: 'Fasting timer', us: 'Included, free.', them: 'Premium.', winner: 'us' },
    ],
    sources: [
      { label: 'App Store listing', labelEs: 'Página en el App Store', url: 'https://apps.apple.com/us/app/lose-it-calorie-counter/id297368629' },
      { label: 'Help center: intermittent fasting', labelEs: 'Centro de ayuda: ayuno intermitente', url: 'https://loseit.zendesk.com/hc/en-us/articles/49210295161620-Intermittent-Fasting' },
      { label: 'Help center: why your budget changes', labelEs: 'Centro de ayuda: por qué cambia tu presupuesto', url: 'https://loseit.zendesk.com/hc/en-us/articles/47773659281940-Reasons-Your-Budget-Might-Change' },
      { label: 'Help center: logging food', labelEs: 'Centro de ayuda: registrar alimentos', url: 'https://loseit.zendesk.com/hc/en-us/articles/49210381551380-How-to-Log-Food-in-Lose-It' },
      { label: 'Help center: custom exercises', labelEs: 'Centro de ayuda: ejercicios personalizados', url: 'https://loseit.zendesk.com/hc/en-us/articles/49210064284820-Custom-Exercises' },
    ],
    es: {
      tagline: 'Lose It! es más sencilla que MyFitnessPal y está enfocada de lleno en bajar de peso.',
      short: 'Enfocada en bajar de peso',
      honestSummary:
        'Lose It! es lo que sería MyFitnessPal si lo hubieran rediseñado esta década: una app enfocada primero en bajar de peso, con una interfaz pulida de verdad y una base de datos grande con alimentos verificados por su equipo. Si lo que quieres es un solo flujo claro para bajar de peso, es una buena app. Ignia se diferencia en alcance, no en calidad: suma un registro de entrenamiento y el mantenimiento medido, y regala lo que Lose It! deja en Premium, como el escáner de códigos de barras y el cronómetro de ayuno.',
      rows: [
        { feature: 'Precio', us: 'Gratis, sin anuncios.', them: 'Gratis con anuncios; Premium es una suscripción pagada.', highlight: 'Gratis, sin anuncios' },
        { feature: 'Base de datos de alimentos', us: 'Datos de alimentos del USDA dentro de la app, más Open Food Facts.', them: 'Más de 56 millones de alimentos y recetas, con alimentos verificados por su equipo que puedes filtrar, y creador de recetas.' },
        { feature: 'Escáner de códigos de barras', us: 'Incluido, gratis.', them: 'Premium.', highlight: 'Escáner gratis' },
        { feature: MM_ES, us: 'Mantenimiento medido con la tendencia de 14\u00a0días de tu peso y lo que comes.', them: 'Presupuesto por fórmula a partir de tu perfil que se ajusta según cambia el peso que registras.', highlight: 'Con tu tendencia de 14\u00a0días' },
        { feature: 'Entrenamiento de fuerza', us: 'Una pestaña de entrenamiento de verdad: plantillas, series, repeticiones en reserva (RIR) y progresión automática.', them: 'Entradas de ejercicio con nombre, duración y calorías quemadas.' },
        { feature: 'Cronómetro de ayuno', us: 'Incluido, gratis.', them: 'Premium.' },
      ],
    },
  },
  {
    slug: 'cronometer',
    name: 'Cronometer',
    tagline: 'Cronometer is the micronutrient nerd’s tracker.',
    short: 'Micronutrient detail',
    honestSummary:
      'Cronometer is the gold standard if you care about micronutrients — vitamins, minerals, omega ratios, fiber — tracking roughly 84 nutrients per food from USDA and NCCDB data. If you want a complete nutritional picture, including for clinical reasons, Cronometer is the right tool and Ignia is not trying to be. Ignia deliberately leaves micros out so the daily flow stays fast. One difference is worth knowing because it is structural rather than a missing feature: Cronometer’s staff have said (2019) it cannot offer an offline mode, because its database license agreements don’t allow storing the data on your device. Ignia bundles public-domain USDA data, which is exactly why it can work with no signal.',
    rows: [
      { feature: 'Price', us: 'Free, no ads.', them: 'Free tier available; Gold is about $60/yr.', winner: 'us', highlight: 'Free, no ads' },
      { feature: 'Micronutrients', us: 'Not tracked. Left out on purpose.', them: 'About 84 nutrients per entry. Best in the category.', winner: 'them' },
      { feature: 'Offline logging', us: 'Search and log with no signal: the food data comes inside the app.', them: 'No offline mode, per its staff (2019): its database licenses don’t allow storing the data on your device.', winner: 'us', highlight: 'Logs with no signal' },
      { feature: MM_EN, us: 'Maintenance measured from your own 14\u2011day trend.', them: 'Formula estimate (Mifflin-St Jeor plus activity), with a target set from your weight goal.', winner: 'us', highlight: 'From your own 14\u2011day trend' },
      { feature: 'Fasting timer', us: 'Included, free.', them: 'Gold.', winner: 'us' },
      { feature: 'Strength training', us: 'Templates, sets, reps in reserve (RIR) and automatic progression in the app.', them: 'Exercise entries by activity, duration and intensity, converted to calories burned.', winner: 'us' },
    ],
    sources: [
      { label: 'Gold pricing', labelEs: 'Precio de Gold', url: 'https://cronometer.com/gold/index.html' },
      { label: 'Staff answer on offline use (forum, 2019)', labelEs: 'Respuesta de su personal sobre el uso sin internet (foro, 2019)', url: 'https://forums.cronometer.com/discussion/2405/strategy-for-offline-use' },
      { label: 'Help center: energy expenditure', labelEs: 'Centro de ayuda: gasto energético', url: 'https://support.cronometer.com/hc/en-us/articles/33132110153492-Mobile-Targets-Energy-Expenditure' },
      { label: 'Help center: fasting', labelEs: 'Centro de ayuda: ayuno', url: 'https://support.cronometer.com/hc/en-us/articles/360036016612-Mobile-Fasting' },
      { label: 'Help center: adding exercise', labelEs: 'Centro de ayuda: añadir ejercicio', url: 'https://support.cronometer.com/hc/en-us/articles/360020448572-Mobile-Add-Exercise' },
    ],
    es: {
      tagline: 'Cronometer es la app de los fanáticos de los micronutrientes.',
      short: 'Detalle de micronutrientes',
      honestSummary:
        'Cronometer es la referencia si te importan los micronutrientes (vitaminas, minerales, proporciones de omega, fibra): registra unos 84 nutrientes por alimento con datos de USDA y NCCDB. Si quieres el cuadro nutricional completo, incluso por razones clínicas, Cronometer es la herramienta correcta e Ignia no intenta serlo. Ignia deja los micros fuera a propósito para que el día a día sea rápido. Hay una diferencia que conviene conocer, porque es estructural y no una función que falta: el personal de Cronometer dijo (2019) que no puede ofrecer un modo sin internet, porque los acuerdos de licencia de sus bases de datos no permiten guardarlas en tu teléfono. Ignia incluye datos de USDA de dominio público, y por eso mismo funciona sin señal.',
      rows: [
        { feature: 'Precio', us: 'Gratis, sin anuncios.', them: 'Tiene versión gratis; Gold cuesta unos $60 al año.', highlight: 'Gratis, sin anuncios' },
        { feature: 'Micronutrientes', us: 'No los registra: los dejamos fuera a propósito.', them: 'Unos 84 nutrientes por entrada. Lo mejor de la categoría.' },
        { feature: 'Registro sin internet', us: 'Busca y registra sin señal: los datos de alimentos vienen dentro de la app.', them: 'No funciona sin internet, según su personal (2019): las licencias no permiten guardar la base de datos en el teléfono.', highlight: 'Registra sin señal' },
        { feature: MM_ES, us: 'Mantenimiento medido con tu propia tendencia de 14\u00a0días.', them: 'Estimado por fórmula (Mifflin-St Jeor más actividad), con una meta fijada según tu meta de peso.', highlight: 'Con tu tendencia de 14\u00a0días' },
        { feature: 'Cronómetro de ayuno', us: 'Incluido, gratis.', them: 'Gold.' },
        { feature: 'Entrenamiento de fuerza', us: 'Plantillas, series, repeticiones en reserva (RIR) y progresión automática en la app.', them: 'Entradas de ejercicio por actividad, duración e intensidad, convertidas en calorías quemadas.' },
      ],
    },
  },
  {
    slug: 'macrofactor',
    name: 'MacroFactor',
    tagline: 'MacroFactor is the leading paid app for measured maintenance (adaptive TDEE).',
    short: 'Measured maintenance, paid',
    honestSummary:
      'MacroFactor is the closest thing to a direct competitor on measured maintenance (adaptive TDEE). Built by the Stronger By Science team, it re-estimates your expenditure from your intake and weight change and adjusts your plan every week. If you want the most sophisticated version of this one idea and are happy to pay for it, buy MacroFactor — it is genuinely excellent. The differences are price and breadth: it costs about $72 a year with no free tier beyond a 7\u2011day trial, its photo logging sits inside that subscription, and it has no true offline mode.',
    rows: [
      { feature: 'Price', us: 'Free.', them: 'About $72/yr. No free tier — a 7\u2011day trial, then it is paid.', winner: 'us', highlight: 'Free, no subscription' },
      { feature: MM_EN, us: 'Maintenance measured from your 14\u2011day weight and intake trend.', them: 'Best in class. Built by exercise scientists; recalibrates every week.', winner: 'them' },
      { feature: 'Offline logging', us: 'Search and log with no signal.', them: 'No true offline mode: full food search needs a connection; history foods and cached results still work.', winner: 'us', highlight: 'Logs with no signal' },
      { feature: 'Photo scan', us: 'AI photo scan, free: 3 scans a day.', them: 'Offered (Snap), inside the paid subscription.', winner: 'us', highlight: 'Free AI photo scan' },
      { feature: 'Coaching', us: 'A coach that answers from your own log; no article library.', them: 'Weekly check-ins that adjust your targets, plus an in-app Knowledge Base.', winner: 'them' },
    ],
    sources: [
      { label: 'Website', labelEs: 'Sitio web', url: 'https://macrofactor.com/macrofactor/' },
      { label: 'Help center: offline mode', labelEs: 'Centro de ayuda: modo sin internet', url: 'https://help.macrofactorapp.com/en/articles/28-does-macrofactor-have-an-offline-mode' },
      { label: 'Features guide', labelEs: 'Guía de funciones', url: 'https://macrofactor.com/10-macrofactor-features/' },
    ],
    es: {
      tagline: 'MacroFactor es la app pagada líder en mantenimiento medido (TDEE adaptativo).',
      short: 'Mantenimiento medido, pagado',
      honestSummary:
        'MacroFactor es lo más parecido a un competidor directo en mantenimiento medido (TDEE adaptativo). Lo creó el equipo de Stronger By Science; recalcula tu gasto con lo que comes y cómo cambia tu peso, y ajusta tu plan cada semana. Si quieres la versión más sofisticada de esta idea y no te molesta pagar, compra MacroFactor: es excelente de verdad. Las diferencias son precio y alcance: cuesta unos $72 al año sin versión gratis más allá de una prueba de 7\u00a0días, el registro con foto está dentro de esa suscripción y no tiene un modo sin internet completo.',
      rows: [
        { feature: 'Precio', us: 'Gratis.', them: 'Unos $72 al año. Sin versión gratis: una prueba de 7\u00a0días y luego pagas.', highlight: 'Gratis, sin suscripción' },
        { feature: MM_ES, us: 'Mantenimiento medido con la tendencia de 14\u00a0días de tu peso y lo que comes.', them: 'Lo mejor de la categoría. Creado por científicos del ejercicio; se recalibra cada semana.' },
        { feature: 'Registro sin internet', us: 'Busca y registra sin señal.', them: 'No funciona del todo sin internet: buscar en toda la base de datos requiere conexión; los alimentos de tu historial y los resultados guardados sí funcionan.', highlight: 'Registra sin señal' },
        { feature: 'Escaneo de fotos', us: 'Escaneo de fotos con IA, gratis: 3 escaneos al día.', them: 'Lo ofrece (Snap), dentro de la suscripción pagada.', highlight: 'Escaneo de fotos con IA gratis' },
        { feature: 'Guía y asesoría', us: 'Un asesor que responde a partir de tu propio registro; no hay biblioteca de artículos.', them: 'Revisiones semanales que ajustan tus metas, más una base de conocimiento dentro de la app.' },
      ],
    },
  },
  {
    slug: 'calai',
    name: 'Cal AI',
    tagline: 'Cal AI is the viral photo tracker that made one feature famous.',
    short: 'Photo-first logging',
    honestSummary:
      'Cal AI made photo-based logging mainstream: snapping a meal is the core of the app. If photo-only logging is the whole of what you want, it is a good app. Ignia ships photo scanning too, free, but treats it as one way in among several rather than the entire product.',
    rows: [
      { feature: 'Price', us: 'Free.', them: 'Its store listing says scan results require a subscription.', winner: 'us', highlight: 'Free, no subscription' },
      { feature: 'Photo scan', us: 'AI photo scan, free, 3 scans a day.', them: 'The feature the whole app is built around.', winner: 'them' },
      { feature: MM_EN, us: 'Maintenance measured from your 14\u2011day trend.', them: 'Targets from an onboarding questionnaire; no automatic recalibration is claimed.', winner: 'us', highlight: 'From your own 14\u2011day trend' },
    ],
    sources: [
      { label: 'Website', labelEs: 'Sitio web', url: 'https://www.calai.app/' },
      { label: 'App Store listing', labelEs: 'Página en el App Store', url: 'https://apps.apple.com/us/app/cal-ai-calorie-tracker/id6480417616' },
    ],
    es: {
      tagline: 'Cal AI es la app viral de fotos que hizo famosa una sola función.',
      short: 'Todo con fotos',
      honestSummary:
        'Cal AI popularizó el registro con fotos: tomarle una foto a la comida es el centro de la app. Si registrar solo con fotos es todo lo que quieres, es una buena app. Ignia también tiene escaneo con foto, gratis, pero lo trata como una forma más de registrar entre varias, no como el producto entero.',
      rows: [
        { feature: 'Precio', us: 'Gratis.', them: 'Su página en la tienda dice que los resultados del escaneo requieren suscripción.', highlight: 'Gratis, sin suscripción' },
        { feature: 'Escaneo de fotos', us: 'Escaneo de fotos con IA, gratis, 3 escaneos al día.', them: 'La función alrededor de la cual gira toda la app.' },
        { feature: MM_ES, us: 'Mantenimiento medido con tu tendencia de 14\u00a0días.', them: 'Metas a partir de un cuestionario inicial; no dice que se recalibren solas.', highlight: 'Con tu tendencia de 14\u00a0días' },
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
