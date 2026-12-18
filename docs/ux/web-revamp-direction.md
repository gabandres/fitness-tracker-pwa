# ignia.fit revamp: design direction (2026-12)

Brief: the public site "feels completely dated". Rebuild it for the January 1 fresh-start season to the level of a
current top-tier consumer app site, scored against `ux-review` core + web pack with every criterion above 9.
Scope: every public page plus the shared header, footer and tokens. Out of scope: `/admin`, admin gate, auth-action
behaviour, privacy/terms wording, rewrites, Firestore reads.

## Direction in three lines

1. **Quiet confidence.** Warm-white and near-black canvases, one family (Geist), big tight headlines, generous air;
   the ember of the app icon is the only loud colour and it marks one thing per view.
2. **Show the real app.** Product imagery is real captures of the current build in a CSS device frame, per
   language and per colour scheme. No drawn UI, no invented numbers, no testimonials.
3. **Say the wedge plainly.** Measured maintenance (ADR-0024), protein-first targets, lifting in the same app, and
   every feature free where the category charges, with dated sources.

## Type

One variable family, **Geist** (sans 100–900) + **Geist Mono** (400–600), self-hosted from `public/fonts/`
(latin subset, 29 KB + 23 KB woff2, `font-display: swap`, preloaded). The Google Fonts links (DM Sans, Instrument
Serif, JetBrains Mono, Manrope, Geist) are gone: they were render-blocking third-party CSS. Admin uses the same
Geist files, so it renders as before.

| Token | Size (fluid) | Weight / tracking | Use |
|---|---|---|---|
| `--s-fs-display` | 2.75 → 5rem | 640 / -0.045em, lh 1.0 | landing hero H1 |
| `--s-fs-h1` | 2.25 → 3.5rem | 640 / -0.04em, lh 1.05 | page H1 |
| `--s-fs-h2` | 1.875 → 2.75rem | 620 / -0.035em, lh 1.1 | section heads |
| `--s-fs-h3` | 1.1875 → 1.375rem | 600 / -0.015em | card titles |
| `--s-fs-lead` | 1.125 → 1.3125rem | 400, lh 1.55 | standfirst |
| body | 1.0625rem (1rem < 480px) | 400, lh 1.6 | prose, max 68ch |
| `--s-fs-sm` | 0.875rem | 450 | captions, table cells |
| eyebrow | 0.8125rem | 560, sentence case, accent dot | section labels |

Figures use Geist Mono with tabular numbers. Copy is **sentence case** (the old lowercase voice read as dated).

## Colour (all pairs checked, WCAG 2.2 AA)

| Token | Light | Dark | Contrast (on bg) |
|---|---|---|---|
| `--s-bg` | `#fbfaf7` | `#0b0a09` | |
| `--s-bg-2` (alt band) | `#f3f1ec` | `#121110` | |
| `--s-surface` (cards) | `#ffffff` | `#181614` | |
| `--s-ink` | `#15120e` | `#f6f3ee` | 17.9 / 17.9 |
| `--s-ink-2` (body soft) | `#48423a` | `#c8c1b6` | 9.5 / 11.1 |
| `--s-ink-3` (captions) | `#665f55` | `#9d958a` | 6.0 / 6.7 (≥5.6 on every surface) |
| `--s-accent` (ember, large/graphic only) | `#e5531a` | `#ff7440` | 3.6 / 7.4 |
| `--s-accent-ink` (small accent text, focus) | `#b23f0d` | `#ff8a5c` | 5.6 / 8.5 |
| `--s-field` (input borders, 1.4.11) | `#8a8276` | `#776f64` | 3.6 / 4.0 |
| `--s-mint` (the "free / included" mark) | `#0e7a52` | `#3ddc97` | 5.1 / 11.2 |
| `--s-line` / `--s-line-2` | `#e7e3db` / `#d6d0c5` | `#26231f` / `#3a352f` | decorative only |

Primary button: ink on light, paper on dark (18.7 / 16.9). Focus ring: 2 px `--s-accent-ink`, 3 px offset (≥5:1).
The site follows `prefers-color-scheme` with CSS only, so there is no theme flash. The retired app's stored palette
(`macrolog.theme`) now applies to `/admin` and the auth-action page only.

## Space, shape, motion

4 px base: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128. Section padding `clamp(72px, 10vw, 136px)`; container 1200 px,
gutters `clamp(20px, 5vw, 40px)`. Radii 10 (controls), 16 (cards), 28 (feature panels), 999 (pills). Shadows: two soft
layers, none in dark (lines instead). Motion: 180/280 ms, one ease; fade-up reveal on landing sections only, inert
without JS and under `prefers-reduced-motion`.

Targets: every link and control ≥44 px tall on touch layouts (inline prose links excepted, 24 px minimum).

## Components (`src/styles-site.css`, `src/app/components/site/`)

- **Site header**: sticky, translucent, hairline on scroll. Wordmark, five destinations (Features, Calculator,
  Compare, FAQ, Support), language switch, one CTA ("Get the app"). Under 900 px: wordmark + CTA + a Menu button
  that opens a disclosure panel (Esc closes, focus returns).
- **Season band**: a slim ember band above the header, shown **26 Dec – 31 Jan by the visitor's local date**. The
  site is client-rendered (prerendering writes `<head>` and a `<noscript>` fallback only), so the band is decided
  before first paint of the body and never flashes; outside the window nothing renders and the copy elsewhere is
  evergreen.
- **Buttons**: primary (ink), secondary (outlined), text link with arrow. Store badges are the official artwork.
- **Device frame**: CSS bezel around a `<picture>` that picks the capture by language (en / es-PR) and colour
  scheme (`media="(prefers-color-scheme: dark)"`), AVIF then WebP, explicit width/height.
- **Card / bento cell**, **fact strip**, **comparison table** (row headers, "free" in mint with a check *and* the
  word), **FAQ accordion** (`details/summary`), **chip links**, **form field** (label above, hint, error at the
  field + summary), **prose** (legal, changelog), **footer** (the full site map: calculators, comparisons, targets,
  product, legal, language).

## Landing page, top to bottom

0. Season band (in season only).
1. **Hero**: eyebrow "Free on iPhone and Android"; H1 "Calories and protein, measured to you."; one-sentence
   standfirst (measured maintenance, protein-first, lifting, free); both store badges; "Get your starting target"
   link to the calculator; the public user count only when `public/stats` says ≥100. Visual: Today screen in front,
   Train's live session behind (Spanish: Trends' weekly budget, until the es-PR Train re-capture), ember glow.
2. **Fact strip**: $0 every feature · 14 days to a measured maintenance · 4 ways to log · 0 ads, nothing sold.
3. **Measured, not guessed**: three steps (log, weigh in, the target follows) beside the Trends capture.
4. **Everything is included**: bento of Train with auto-progression (Train "next up" capture), photo scan,
   offline search + barcode (Add food capture), voice, coach (coach capture), protein first, fasting, Health /
   Oura sync, Watch + widgets, import/export. A tile whose capture is missing in the page's language drops the
   shot and goes wide, so the grid still closes.
5. **Free where others charge**: the paywall table from `docs/research/competitive-feature-scan.md` (addendum
   2026-11-19), with the source date printed under it.
6. **Private by design**: the privacy pledge band.
7. **Start from a number**: calculator card, quick targets, comparisons.
8. **Closing CTA**: "Free. The whole app." with both stores.
9. Footer.

## SEO and structure kept

Every URL, title, meta, canonical, hreflang and JSON-LD stays as `prerender-seo.mjs` writes it. The prerendered
pages keep their **visible static footer** (outside `<app-root>`, the permanent crawl graph); it is restyled to the
new tokens and gains the brand line, and the app's own footer renders only where that static footer is absent
(`/`, `/es/`, SPA-only routes), so a page never shows two footers. One `<h1>` per page, `header` / `nav` / `main` /
`footer` landmarks, skip link first in the tab order.

## Product imagery

The only product imagery is a fresh capture of the current build, taken for this revamp (see the manifest note
below). The old `hero-mockup`, `demo-collage`, `og-product` and the 2026-11-08 store set are not used as product
imagery on the site.

Capture used: **2026-12-18**, app commit **15c122d63** (1.2.12, Release simulator build with OTA updates off),
iPhone 16 Pro Max simulator on iOS 27.2 (build Mac), a synthetic capture account with seeded demo data, status bar
fixed at 9:41. Source set: `C:\Users\gabri\ignia-web-shots\2026-12-18\` (`manifest.json`; outside git).

- Copied to `public/screens/<id>-<en|es>-<light|dark>-<390|780>.<avif|webp>`; every slot is 390×847 CSS px, given
  explicit width/height (`src/app/components/site/screens.ts`), dark variants through `<source media>`.
- Screens: `today-hero`, `train-session` (hero); `trends-maintenance` (measured section); `trends-week` (es hero);
  `train-next-up`, `add-food-search`, `coach` (bento). `add-food-search` and `coach` ship dark only by choice.
- **es-PR Train excluded**: the 2026-12-18 es-PR Train shots show English exercise names, so `train-session` and
  `train-next-up` are `EN_ONLY`. When the re-capture lands, copy it in as
  `train-{session,next-up}-es-{light,dark}-{390,780}.{avif,webp}` and switch both entries back to `FULL`; the
  Spanish hero and bento pick them up with no other change.
- Share cards (`og-image.png`, `og-image-es.png`) are type-only, rendered from `scripts/og-card.html` by
  `scripts/render-og-card.mjs`; they show no app UI, so they never go stale with the app.
