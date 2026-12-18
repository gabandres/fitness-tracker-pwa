# Research notes: gym flyer, January 2027 (read 2026-12-18)

Short and actionable. Most QR sources are vendor blogs; the ISO/IEC 18004 text
itself was not read, and GS1 (a standards body) is the strongest source here.
What each rule changed in the flyer is in brackets.

## Reading distance and hierarchy

- **Letter height: about 1 in of cap height per 10 ft of viewing distance.** Sign
  and poster guides agree on it as a starting point, to be checked on the wall
  ([The Sign Shed](https://www.thesignshed.co.uk/pages/viewing-distances),
  [4OVER4](https://v2.4over4.com/guide/poster-typography-design-tips-for-eye-catching-prints),
  [Studio Matrx](https://www.studiomatrx.org/students/wayfinding-and-environmental-graphics/legibility-size-and-viewing-distance)).
  [The 64 pt headline has a cap height of about 0.65 in, readable from about 6–7 ft,
  which is the distance at which someone walking past a gym corkboard notices it.
  Everything else is for the person who has stopped.]
- One message per view, read in this order: what it is, the benefit, how to get it.
  [Eyebrow "Contador de calorías y proteína", then the headline, then the QR card.
  The downscale test (300 px tall) keeps the headline, the phone and the QR
  readable, and the QR still decodes at that size.]

## QR on print

- **Quiet zone: 4 modules on every side** for QR models 1 and 2
  ([Keyence](https://www.keyence.com/resources/types-of-2d-codes_689112002.jsp),
  [GS1 UK](https://www.gs1uk.org/knowledge-hub/qr-codes-powered-by-gs1/how-big-should-a-qr-code-powered-by-gs1-be)).
  [4 modules in the SVG, and the light card adds more around it.]
- **Size: scan distance is roughly 10× the code's width** (rule of thumb; some
  sources drop the factor to about 9 in poor light or with colour). The ISO minimum
  is about 10 mm, and phones want at least twice that
  ([QR Code Generator](https://www.qr-code-generator.com/blog/qr-code-distance/),
  [Uniqode](https://www.uniqode.com/blog/qr-code-best-practices/qr-code-printing-guideline),
  [Deloitte](https://qr.deloitte.com/help/en/article/what-is-the-minimum-size-of-a-qr-code)).
  [Symbol 2.68 in / 6.8 cm (3.2 in with the quiet zone), 1.66 mm modules, so a
  conservative 10:1 reach of about 0.7 m; modern phone cameras do better. A true
  1–2 m reach needs a 10–20 cm code, i.e. a poster: see README §Bigger.]
- **For reference, GS1's retail QR X-dimension is 0.396–0.990 mm** (target 0.495)
  ([GS1 UK](https://www.gs1uk.org/knowledge-hub/qr-codes-powered-by-gs1/how-big-should-a-qr-code-powered-by-gs1-be),
  [GS1 2D playbook](https://ref.gs1.org/sme-guidance/2d-barcode-creation-and-printing-playbook/)).
  That figure is for packs scanned in the hand; our 1.66 mm is about 3× the target.
- **Error correction:** at a fixed printed size, a lower level means fewer, larger
  modules. [M (15% recovery) gives version 6, 41 modules, against Q's version 8,
  49 modules for these URLs. Bigger modules matter more for distance than recovery
  does on a clean, logo-free print.]
- **Contrast: dark modules on a light ground**, no inversion, no colour
  ([GS1 2D colour guide](https://ref.gs1.org/docs/2025/GS1-2D-colour-guide-i10-f-25-02-10)).
  [#15120e on #fbfaf7, 17.9:1.]
- **Tell people why to scan, right next to the code**, starting with a verb
  ([GS1 UK](https://www.gs1uk.org/knowledge-hub/qr-codes-powered-by-gs1/five-ways-to-increase-consumer-adoption-of-qr-codes-powered),
  [Forrester](https://www.forrester.com/blogs/do-qr-codes-right-heres-how),
  [QR Code Generator](https://www.qr-code-generator.com/blog/call-to-action-qr-codes/)).
  [Kicker "Escanea con la cámara", the CTA "Descárgala gratis.", where it lands
  (App Store and Google Play), and a URL to type.]
- **Avoid glare on the code.** [README: matte or soft-touch laminate, not gloss.]

## 2025–2026 high-end print

- Trend sources (Creative Bloq, It's Nice That, Adobe and Vistaprint trend lists)
  agree that type now carries the design: big, tight, confident headlines; warm
  textures and colour that looks printed; and a reaction against smooth "AI" visuals
  ([Creative Bloq](https://www.creativebloq.com/design/graphic-design/texture-warmth-and-tactile-rebellion-the-big-graphic-design-trends-for-2026),
  [It's Nice That](https://www.itsnicethat.com/features/forward-thinking-graphic-trends-2026-graphic-design-120126)).
  [One family (Geist), a deliberate type scale, ember plus warm neutrals, the real
  app instead of illustration, and no gradients, glows or shadows. The owner's
  "no AI slop" list says the same thing.]
- Apple's rules: use only Apple's own badge artwork, unmodified, one per layout,
  and show the app in use
  ([Apple marketing guidelines](https://developer.apple.com/app-store/marketing/guidelines/)).
  [No badges at all: the repo's App Store badge is a local redraw and there is no
  Spanish one. The store names appear as plain text, which keeps the card quiet.]

## Screenshots

`img/today-hero_{en,es-PR}_dark.png` are unedited copies of the raw captures (1320 ×
2868, no crop, resize or recolour; `flyer.css` does the framing). The flyer prints
`img/today-hero_{en,es-PR}_dark_nodate.png` (owner, 2026-12-18: no capture date on a
January flyer): the date row ("Fri, Dec 18" / "History", raw rows 362–457) is cut out
and the same 96 px are added back in the empty gap under the hero card (row 1625
repeated), so the card ends where it did and nothing else moves. No pixel of the UI is
redrawn or recoloured. Same 1320 × 2868.

- **Now (retake, 2026-12-18 ~13:55 AST):** `raw/` of the `2026-12-18c` capture set
  (its `manifest.json` has the details). App 1.2.12 at b4eb3a765, with the
  hero-caption fix 7d04a054a; Release simulator build, iPhone 16 Pro Max, iOS 27.2;
  cold launch; synthetic account. "kcal left" / "kcal restantes" is full size.
  sha256 `2c93ca92…` (en), `e2b31419…` (es-PR).
- **Before:** the `2026-12-18` set (commit 15c122d63), where the caption was tiny.
  Only the caption differs in the rendered flyer; copy and QR are unchanged.
