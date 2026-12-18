# Gym flyer, January 2027 (es-PR + en)

A US Letter flyer for Puerto Rico gyms in the January fresh-start season. Someone
walking past should get it in 3 seconds and install by scanning the QR code.
(The folder name says 2026-01, as in the brief; the flyer is for January 2027.)

## Files

| File (`out/`) | Use |
|---|---|
| `ignia-flyer-es-letter-print-bleed.pdf` | **Print shop, Spanish.** 8.5 × 11 in trim, 0.125 in bleed, crop marks, TrimBox and BleedBox set |
| `ignia-flyer-en-letter-print-bleed.pdf` | Print shop, English |
| `ignia-flyer-es-letter-office.pdf` | Office or home printer, Spanish: no bleed, the art inset 0.25 in so no printer clips it |
| `ignia-flyer-en-letter-office.pdf` | Office printer, English |
| `ignia-flyer-{es,en}-preview.png` | 1236 × 1600 preview for screens and approvals |
| `verify-report.txt` | Output of the last `verify.py` run (QR decode, fonts, dpi, boxes) |
| `qr.json` | The encoded URLs and the QR version and module count |

Spanish is the primary version for PR gyms.

## QR

| | es | en |
|---|---|---|
| Encodes | `https://ignia.fit/es/download?utm_source=flyer&utm_medium=print&utm_campaign=gym-2027-01-es` | `https://ignia.fit/download?utm_source=flyer&utm_medium=print&utm_campaign=gym-2027-01-en` |
| Typed fallback printed | `ignia.fit/es` | `ignia.fit` |

- Vector SVG drawn from `qrcode`'s module matrix: error correction **M**, version
  6, 41 modules plus a 4-module quiet zone, dark #15120e on light #fbfaf7. Printed
  3.2 in with the quiet zone; the symbol is 2.68 in (6.8 cm) with 1.66 mm modules
  (the office PDF is 94.5% of that). NOTES.md explains why M rather than Q.
- **Decode-tested on every output**: `verify.py` rasterises each PDF at 300 and at
  72 dpi and decodes the preview PNG with ZXing, and each must return exactly the
  URL above. All passed (see `verify-report.txt`). The preview also still decodes
  when downscaled to 300 px tall.
- Checked live on 2026-12-18: both URLs return 200 with the UTM query, and the page
  links to `apps.apple.com/app/id6788589414` and
  `play.google.com/store/apps/details?id=fit.ignia.app` (both 200). `ignia.fit` and
  `ignia.fit/es` return 200 with both store links.

**Owner, two things:**

1. **`/download` does not pick a store by device.** It is a landing page with both
   badges, so it is one extra tap. An auto-routing page (UA check: iOS → App Store,
   Android → Play, else stay) would remove the tap; `public/open.html` already has
   the device detection. Either change `/download` or add a new path and re-point
   the QR in `copy.json`, then rebuild. Rebuilding re-runs the decode test.
2. **Nothing records the UTM parameters today.** `download.html` deliberately has no
   analytics, and Hosting does not log query strings unless Cloud Logging is turned
   on. They cost nothing (the code stays version 6), and they start counting if you
   ever enable Hosting logs. The store consoles would also need App Store campaign
   tokens / a Play `referrer` passed through the badge links to attribute installs.

## Design

- **The message:** "Deja de adivinar tus calorías." The supporting line is the
  mechanism: log your meals and weigh in, and after 14 days (`MEASURED_MIN_DAYS`,
  `packages/core/src/tdee.ts`) Ignia knows your burn from your own data. Then free
  with no ads and no subscription, and three short points: protein, photo/barcode/
  voice, lifting with a weight suggestion (the Train screen's "+5 lb" call). Every
  claim is in the live build (`docs/go-to-market.md` §0). There are no ratings,
  user counts or testimonials.
- **Grid:** 0.5 in margins; left column 0.5–4.4 in, gutter 0.5, right column
  4.9–8.0 in. The phone fills the right column exactly and the CTA text below sits
  on the same 4.9 in line. `build.mjs` fails the build if the phone or the CTA
  leaves that line, if text crosses into the QR card, the phone or the 0.25 in safe
  zone, or if the left column crosses 4.4 in.
- **Brand:** the revamped site's dark tokens (`docs/ux/web-revamp-direction.md` in
  the web-revamp worktree): Geist, ember only on the second headline line and the
  small labels, warm neutrals. No gradients, glows, shadows, badges, icons or
  stock imagery, per the owner's "no AI slop" list.
- **Screenshot:** the real Today screen from the second 2026-12-18 capture (app
  1.2.12, commit b4eb3a765, synthetic account), taken after the hero-caption fix.
  Provenance: NOTES.md §Screenshots.
  It is shown flat and upright, with the status bar left as captured, and it prints
  at 459 dpi. The card edge falls in the gap between two app cards.
- **Contrast (WCAG):** headline ember 7.4:1, body ink 17.9:1, card text 9.5–17.9:1,
  smallest label (card kicker, #b23f0d) 5.6:1. All AA, most AAA.
- **Spelling:** checked in both languages, including "y la app" (not "y Ignia",
  which would need "e Ignia").

### The fresh-eyes reviews (owner requirement)

Three rounds by a separate Claude that saw only the PNGs and the owner's list. All
three said "no AI slop". Their flags, and what changed:

- **Removed:** the ember glow behind the phone, the floating "measured" card, the
  stepped shadow, the gradient bezel, the 01/02/03 numerals, the status-dot pill,
  the mono second typeface, the mint second accent, and the three-beat "Free. No
  ads. No subscription.".
- **Fixed:** "y Ignia" → "y la app"; "Tus pesas" → "Tu rutina de pesas"; "código" →
  "código de barras"; the headline's word spacing and leading; the phone now on a
  real column; the stretched screenshot (the aspect ratio was on the bezel box,
  now checked by `verify.py`); the typed URL shortened to `ignia.fit/es`; the
  footer made larger and lighter; the CTA insets matched to the QR; the EN kicker
  changed to "Scan with your camera".
- **Fixed later (2026-12-18):** the microscopic "kcal left" label under "867". It
  was an iOS app bug, fixed in the app (7d04a054a), and the screen was shot again.
- **Not changed, on purpose:** the green charging battery. It is in the real capture
  and would mean editing it. The line under the ring reads "1,464 de 2,331 kcal de meta" and
  "Mantenimiento 2,731 kcal". A Trends capture with a large "Tu mantenimiento 2,731
  kcal" was tried, but it starts mid-scroll (round 3 flagged it HIGH), so Today
  stayed. "Bermudez" stays without an accent, as the legal name is published.

## Printing

- **Paper:** 100 lb cover (≈270 gsm) **matte or silk**, or 80 lb cover at minimum
  so it doesn't curl on a corkboard. For a laminate or a frame, use **matte or
  soft-touch, never gloss**: glare on the code is the most common reason a wall QR
  fails.
- **Where it goes:** a digital press (any print shop) with the `print-bleed` PDF.
  The background is a full-bleed near-black: an office printer will band it and
  leave a white edge, which is why the office PDF builds that edge in on purpose.
- **Colour:** the PDFs are **RGB** (sRGB, from Chromium). Most digital print shops
  take RGB and convert it themselves. If they insist on CMYK, ask them to convert
  with their own profile (e.g. GRACoL 2013 / SWOP) and to print a proof. Expect the
  ember (#ff7440) to come out slightly duller, and ask that the QR modules be
  printed as a single black (100 K), not a four-colour rich black, so a small
  misregistration cannot blur the modules.
- **Hanging:** eye level, about 1.2–1.5 m to the code's centre, away from a light
  that reflects off it. Test-scan the printed sheet from about 1 m before hanging a
  batch.

### Bigger

Letter is the brief. By the 10:1 rule this code reads to about 0.7 m; a reliable
1–2 m needs a 10–20 cm code, i.e. a poster. An 18 × 24 in poster has nearly the
same proportions (Letter × 2.12): it would need a 2× capture (the screenshot would
be 216 dpi at that size, fine for poster distance but under this folder's 300 dpi
rule) and its own render mode in `build.mjs`. That was not built; ask if it's
wanted.

## Regenerate

Everything here is generated from `copy.json` (words, URLs, screenshots),
`flyer.css` (layout) and `build.mjs` (HTML, QR, render). The tools live **outside
the repo**, so nothing is added to the root `package.json` or lockfile:

```sh
T=/some/scratch/dir && mkdir -p "$T" && cd "$T"
npm init -y && npm i playwright qrcode        # Chromium: npx playwright install chromium
python -m venv venv && venv/Scripts/python -m pip install pymupdf zxing-cpp pillow fonttools brotli
cd <repo>/store-assets/print/flyer-2026-01
node build.mjs --tools "$T" --python "$T/venv/Scripts/python.exe"   # renders, then runs verify.py
```

`build.mjs` writes all six outputs, fails on a layout problem, and then runs
`verify.py`, which sets the PDF boxes and exits non-zero on any failed check.
`make-fonts.py` regenerates `fonts/Geist-W*.ttf` from the variable woff2 (static
instances, because Chromium embeds a variable font as Type 3 and print preflights
flag that). Geist is OFL (`fonts/OFL.txt`). A browser-suite hook may hold the
Chromium launch while the load-governor slots are full: run
`python Z:/load-governor/governor.py wait`, then retry.

To change a word, edit `copy.json` and rebuild. To use a newer capture, copy the
PNG into `img/` and point `frontShot` at it.
