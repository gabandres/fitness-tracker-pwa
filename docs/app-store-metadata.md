# App Store Connect — paste-ready metadata

**For:** Ignia · ASC app ID `6788589414` · bundle `fit.ignia.app`
**Written:** 2026-07-23. Source of truth for the claims: `docs/go-to-market.md` §0.

Everything on this page is **metadata-only** — it changes in App Store Connect
with **no new binary and no EAS build**. It is still the biggest ASO lever
available, and none of it is blocked.

*(This used to add "builds are capped until the August 2026 quota reset"; local
builds on `ignia-mac` ended that on 2026-08-03, and the Mac's sale on 2026-11-13
ended those — `docs/build-infrastructure.md`. Metadata is valuable on its own
merits either way.)*

**Before pasting, re-read the not-claimable list** (`go-to-market.md` §0). If
a build flag flips, this file is stale. Nothing here mentions Pro or trials —
those stay off. **The rest of that old list has since SHIPPED and this copy
still omits them deliberately**: photo-scan is on and free (ADR-0017), Health
sync, the widget and the Watch app are in the binary, and Android is on Play
production (this said "alpha, production submitted" until 2026-11-19). Omission is a choice about App Store copy, not a statement that
the features are unbuilt — check `STATUS.md` before repeating "unbuilt"
anywhere.

---

## Applied status

**State does not live in this file — `STATUS.md` §1 owns it.** This section has
been rewritten four times because each snapshot expired before anyone read it;
the version that stood here until 2026-08-15 still said 1.1.0 was in
*Prepare for Submission* and had never gone to App Review, a week after it was
approved and released. What follows is a pointer and a re-check command, not a
record.

Re-read the live truth:

```sh
node -e "import('./scripts/asc-client.mjs').then(async({api,APP_ID})=>{const r=await api('GET','/v1/apps/'+APP_ID+'/appStoreVersions?limit=5');r.data.forEach(v=>console.log(v.attributes.versionString,v.attributes.appStoreState))})"
```

**Run it rather than reading a number here.** This paragraph carried
`1.2.0 READY_FOR_SALE (build 55)` from 2026-08-19 until 2026-08-25, five days
after it stopped being true: **1.2.1 / build 60 went `READY_FOR_SALE` on
2026-08-24**, auto-released because `releaseType` had been flipped `MANUAL` →
`AFTER_APPROVAL`. `STATUS.md` §1 owns the live number; this file owns the
listing *fields*.

The durable part is why 1.2.1 had to exist at all: builds 55, 57 and 58 all
carried the version string `1.2.0`, and an App Store version only accepts builds
whose string matches it — so no TestFlight build could be promoted and shipping
SDK 57 required a fresh marketing version, not a promotion.

**What is applied as listing metadata** (the thing this file *does* own): the
English and es-MX name, subtitle, description, keywords, promotional text and
URLs are saved and unchanged since 1.1.0. Only the What's New text moves per
release — see the newest What's New block below.

**This file is the source of truth for listing field values.** `go-to-market.md`
owns positioning and strategy; The pre-launch listing draft was deleted
2026-07-29 (recoverable from git history); it duplicated these fields and
drifted — don't reintroduce a second copy.

**Correction 1 — only promotional text is live-editable.** The draft claimed
the support/marketing URLs could also be changed on a released version. They
can't: on a version in *Ready for Distribution*, ASC exposes an Edit control
for **promotional text and copyright only**. Name, subtitle, keywords,
description, URLs and screenshots are all read-only until a new version
exists. That makes creating the next version the gate for everything else.

**Correction 2 — the app name stays `Ignia — Calories & Training`.** The draft
renamed it to "Ignia: Calories & Lifts". That was a regression: the live name
already indexes *Calories* **and** *Training*, and "training" outsearches
"lifts". The app name is the highest-weighted field Apple indexes, so dropping
a strong term out of it to gain a weaker one is a net loss. Keywords below are
built around keeping it.

There is also a constraint the draft didn't know about: per an earlier listing draft
(git history), the bare word **"Ignia" was already reserved by another
developer** in App Store Connect, which is *why* the listing title carries a
descriptor at all. The on-device name (from `app.json`) is still just "Ignia".

**Third defect class, caught only on re-read: a stray `a` at the start of three
fields.** `Ctrl+A` intermittently failed to register as a modifier while
driving ASC, so the `a` landed as a literal character — it hit the English
promotional text and the Spanish promotional text and What's New. All fixed.
**Verify every field after saving; the character counter is the tell** (a
166-char promo showing 3 remaining instead of 4 means a stray character).

**The real ASO win was the keyword field.** It previously read
`calorie,protein,macro,tracker,food,diet,weight,fasting,workout,gym,lifting,cut,tdee,nutrition`
— but `calorie` was already in the app name and `protein`, `tracker` and
`fasting` were already in the subtitle. Apple indexes name, subtitle and
keywords separately, so those four terms were dead weight: roughly **30 of 100
characters wasted**. Reclaiming them bought `counter`, `strength`, `barcode`,
`carb` and `bulk`.

---

## How to apply

ASC → **Ignia** → *(left rail)* **App Store** tab.

| Field | Where | Needs review? |
|---|---|---|
| Promotional text | Version page | **No** — live within minutes, any time |
| **Copyright** | Version page | **No** — live-editable on a released version, same slot as promotional text |
| Description, keywords, support URL | Version page | Yes — with the next submission |
| Name, subtitle | Version page | Yes |
| Screenshots | Version page → Media | Yes |
| Localization (es-MX) | Version page → language dropdown → **+** | Yes |

**Promotional text is the free slot.** It updates without review and without
a build. Use it for anything time-sensitive; the description can't do that.

**Copyright — the current value is `2026 Bermudez Systems LLC`.** Set on 1.2.1
via `PATCH /v1/appStoreVersions/{id}` on **2026-08-26**, and the store renders
it as *© 2026 Bermudez Systems LLC*. It read `2026 Gabriel Bermúdez` until then:
the Apple individual→organization migration moved the **Seller** name
automatically (the product page showed *Bermudez Systems LLC* the same day) but
**copyright is per-version metadata and does not follow the entity** — it stayed
on the personal name, which is how it was spotted. The older released versions
(1.0, 1.1.0, 1.2.0) still carry the personal name and are deliberately left
alone: only the live version's copyright is displayed, and rewriting historical
versions has no upside. **Carry `2026 Bermudez Systems LLC` into every new
version** — ASC does not inherit it from the previous one reliably, and nothing
in `npm run doctor` checks it.

> **Important:** editing description/keywords/screenshots puts the version in
> *Prepare for Submission*. Those edits only go live attached to a submission.
> If you don't want to submit now, change **promotional text only** — it takes
> effect immediately on the live listing.

---

## 1. English (primary) — APPLIED

### App name — 27/30 · **unchanged, do not edit**
```
Ignia — Calories & Training
```

### Subtitle — 26/30 · saved
```
Adaptive macros + workouts
```

### Promotional text — 166/170 · *updates live, no review*
```
Your calorie target shouldn't be a guess. Ignia learns your real metabolism from your weight trend and adjusts it — and logs your lifts too. Free, no ads, no paywall.
```

### Keywords — 98/100 · comma-separated, **no spaces after commas** · saved
```
protein,counter,tdee,gym,lifting,strength,fasting,weight,diet,food,barcode,carb,cut,bulk,nutrition
```
Words already in the name (*calories, training*) and subtitle (*adaptive,
macros, workouts*) are deliberately absent — Apple indexes those fields
separately, so repeating a term buys nothing while costing characters. If the
name or subtitle ever changes, rebuild this list against the new wording.

### Description
```
Ignia is a calorie and macro tracker that adapts to your body — and tracks
your training in the same app. Everything is free. No ads, no subscription,
no locked features.

WHY IT'S DIFFERENT
Most apps hand you a fixed calorie number and never change it. Your body
isn't fixed. Ignia learns your real maintenance calories from your own
weight trend and adjusts your targets as you go, so progress doesn't stall
after week three. And unlike other macro apps, it has a proper strength
log built in — you don't need a second app for the gym.

LOG A MEAL IN SECONDS
• Scan a barcode
• Search USDA FoodData Central and Open Food Facts
• Type it in plain language — "2 eggs and a bagel"
• Tap a saved preset, custom food, or recipe

TARGETS THAT KEEP UP
• Recalibrated from your real weight trend, not a one-time formula
• Weekly insights, calorie budget, and weight-trend projection
• Protein, carb and fat goals
• An AI coach that reads your actual logs — not generic advice

TRAIN, NOT JUST EAT
• Workout templates with set / rep / RIR logging
• Automatic progression suggestions
• Plate calculator and warm-up generator
• Cluster set support

ALSO INCLUDED
• Intermittent fasting timer
• Body weight, measurements and body-fat estimate
• Import from MyFitnessPal, Lose It! or Cronometer
• Export everything to CSV, any time
• Full English and Spanish (Puerto Rico)

YOUR DATA IS YOURS
No ads. No data selling. No cross-app tracking. Export or delete your
account from inside the app whenever you want.

Ignia is free because it's a solo project, not a funding round. Nothing
is locked, and nothing is upsold.

Ignia is not a medical device and does not provide medical advice.
```

> **APPLIED 2026-08-19 to the 1.2.1 submission** — which has since been
> approved and released as build 60 on 2026-08-24, so this copy is LIVE on the
> App Store rather than pending. Along
> with one further correction this block does not show: the search bullet read
> `• Search USDA FoodData Central and Open Food Facts` in BOTH locales and now
> reads `• Search a built-in USDA food database` (es-MX: `• Busca en una base de
> datos USDA integrada`). Text search stopped calling Open Food Facts on
> 2026-08-19 — server-side, so the old line was already false for every live
> user, not just for 1.2.1. OFF still serves barcode. Original note follows.
>
> **The tip sentence was removed 2026-08-19 and the LIVE en-US listing still
> has it.** Read from ASC that day: en-US description contains "There's an
> optional tip if you want to support it", while all three `fit.ignia.tip.*`
> consumables are `DEVELOPER_REMOVED_FROM_SALE` and `FEATURES.tips=false` on
> both platforms — the listing advertises a purchase that cannot be made. The
> es-MX description never mentioned it, so only en-US drifted. Description copy
> is not editable on a released version, so this ships with the **next version
> submission** — do not forget to paste the block above when creating it.

### URLs
| Field | Value |
|---|---|
| Support URL | `https://ignia.fit/support` |
| Marketing URL | `https://ignia.fit/download` |
| Privacy Policy URL | `https://ignia.fit/privacy` |

> Marketing URL now points at `/download` rather than the homepage — it's the
> page written to convert a store visitor, and it carries the browser fallback
> for anyone who bounces off the install.

### What's New — 1.2.12 · submitted 2026-12-18 with build 76

`scripts/asc-release-version.mjs` carries this copy; keep the two in step.

**en-US**

```
• Same as yesterday: log a meal you had yesterday again in one tap.
• After your first log, Ignia offers one quiet reminder at that meal's time the next day. Change it or turn it off in Settings.
• Your week reads "N of 7 days logged", your first week shows what you have averaged so far, and coming back after a break starts calmly with today.
• Also since 1.2.11: plans with a calorie range and a weekly budget, vacation mode, a medication log, nutrition-label scanning, and clearer screens with better large-text support.es-MX• Igual que ayer: registra de nuevo con un toque una comida que comiste ayer.
• Después de tu primer registro, Ignia te ofrece un recordatorio discreto a la hora de esa comida al día siguiente. Cámbialo o apágalo en Ajustes.
• Tu semana dice "N de 7 días registrados", tu primera semana muestra tu promedio hasta ahora y, si vuelves después de una pausa, empiezas con calma por hoy.
• Además desde 1.2.11: planes con un rango de calorías y un presupuesto semanal, modo vacaciones, registro de medicamentos, lectura de etiquetas nutricionales y pantallas más claras con mejor soporte para texto grande.
```

**es-MX**

```
• Igual que ayer: registra de nuevo con un toque una comida que comiste ayer.
• Después de tu primer registro, Ignia te ofrece un recordatorio discreto a la hora de esa comida al día siguiente. Cámbialo o apágalo en Ajustes.
• Tu semana dice "N de 7 días registrados", tu primera semana muestra tu promedio hasta ahora y, si vuelves después de una pausa, empiezas con calma por hoy.
• Además desde 1.2.11: planes con un rango de calorías y un presupuesto semanal, modo vacaciones, registro de medicamentos, lectura de etiquetas nutricionales y pantallas más claras con mejor soporte para texto grande.
```

### What's New — 1.2.11 · submitted 2026-11-06 with build 75

`scripts/asc-release-version.mjs` carries this copy; keep the two in step.

**en-US**

```
• Steps that keep up: your daily steps now update from Apple Health in the background, about hourly, without opening Ignia. Today shows them against your usual count, Trends shows a 7-day average, and a trip lists its steps day by day.
• Workouts that fit the gym you are in: pause and resume a workout, log each lift in kg or lb (remembered per gym), and swap a lift for an alternative in one tap.
• Your data export now includes one row of steps per day.
```

**es-MX**

```
• Pasos al día: tus pasos diarios ahora se actualizan desde Apple Health en segundo plano, más o menos cada hora, sin abrir Ignia. Hoy los compara con lo usual, Tendencias muestra un promedio de 7 días y un viaje lista sus pasos día por día.
• Entrenamientos para el gimnasio donde estés: pausa y reanuda un entrenamiento, registra cada ejercicio en kg o lb (se recuerda por gimnasio) y cambia un ejercicio por una alternativa con un toque.
• Tu exportación de datos ahora incluye una fila de pasos por día.
```

### What's New — 1.2.10 · submitted 2026-10-22 with build 74 (supersedes the never-submitted 1.2.9 / build 73)

`scripts/asc-release-version.mjs` carries this copy; keep the two in step.

**en-US**

```
• Faster: switching between Today, Train, Trends and Body no longer reloads each tab, saving a meal and searching foods are quicker, and the app catches up right away when you come back to it.
• Smarter workouts: a lift moves up a step once you reach 15 reps at your target effort, a set logged closer to failure than its target RIR is flagged as you log it, and straight-set lifts now count toward your weekly volume.
• Smoother and more stable: updated animation, keyboard and crash-reporting components, and full-screen support for iPhone Duo.
```

**es-MX**

```
• Más rápida: cambiar entre Hoy, Entrenar, Tendencias y Cuerpo ya no recarga cada pestaña, guardar una comida y buscar alimentos es más ágil, y la app se pone al día enseguida cuando regresas.
• Entrenamientos más inteligentes: el peso sube un paso cuando llegas a 15 repeticiones con tu esfuerzo meta, una serie registrada más cerca del fallo que tu RIR meta se marca al registrarla, y los ejercicios de series rectas ahora cuentan en tu volumen semanal.
• Más fluida y estable: componentes de animación, teclado y reporte de errores actualizados, y soporte de pantalla completa para el iPhone Duo.
```

### What's New — 1.2.8 · submitted 2026-10-15 (supersedes the never-submitted 1.2.7)

`scripts/asc-release-version.mjs` carries this copy; keep the two in step.

**en-US**

```
• Log your next set from the Lock Screen: tap Done on the workout's Live Activity (iPhone) or live notification (Android) without opening the app.
• Workouts finish cleaner: Zone 2 cardio asks for an effort rating, blank RIRs can be set in one tap, and weekly volume shows the dates of your current rotation.
• Undo, edit or delete a meal and Apple Health updates too; your widget and watch now roll over at the time your day starts, not midnight.
```

**es-MX**

```
• Registra tu próxima serie desde la pantalla bloqueada: toca Listo en la Actividad en vivo del entrenamiento (iPhone) o en la notificación en vivo (Android) sin abrir la app.
• Los entrenamientos terminan mejor: el cardio en Zona 2 pide tu nivel de esfuerzo, los RIR vacíos se completan con un toque y el volumen semanal muestra las fechas de tu rotación actual.
• Deshaz, edita o borra una comida y Apple Salud también se actualiza; tu widget y tu reloj cambian de día a la hora en que empieza tu día, no a medianoche.
```

### What's New — 1.2.6 · submitted with build 70 (native segmented controls, gram weight on logged rows)

`scripts/asc-release-version.mjs` carries this copy; keep the two in step.

**en-US**

```
• Choices look and feel like the rest of your phone: the ranges on Trends and Body, and units, theme and language in Settings, now use the system's own segmented control.
• Fix a weighed food later: a food you logged by weight remembers it, so changing it to 180 g instead of 150 redoes the numbers for you.
• Fields stay above the keyboard, large text reads better, half-height sheets are solid to the bottom, and delete has its own red so it no longer looks like every other button.
```

**es-MX**

```
• Las opciones se ven y se sienten como el resto de tu teléfono: los rangos en Tendencias y Cuerpo, y las unidades, el tema y el idioma en Ajustes, usan ahora el control segmentado del sistema.
• Corrige después una comida pesada: lo que registraste por peso lo recuerda, así que cambiarlo a 180 g en vez de 150 recalcula los números por ti.
• Los campos se quedan sobre el teclado, el texto grande se lee mejor, las hojas a media altura son sólidas hasta abajo y borrar tiene su propio rojo para no parecerse a los demás botones.
```

### What's New — 1.2.3 · submitted 2026-09-05 (the re-shot screenshots ship with it)

Written against App Store 1.2.2 / build 63. Everything listed already reached
1.2.2 users over the air (`apps/mobile/docs/fingerprint-ledger.md` rows 2026-09-04/05); the
binary bakes it in for fresh installs and carries the new screenshots. The
machine-readable copy is `WHATS_NEW` in `scripts/asc-release-version.mjs`,
which uploads it; this block is the source of truth for wording. The script now
PATCHes `usesIdfa: false` on every version it submits (read back on 1.2.3), so
the per-version reminder below is closed for good.

**en-US**
```
• Reached your goal? One tap on Body switches Ignia to maintenance: your target moves to the calories you have been measured to burn, and the streak nudges go quiet.
• Your calorie target now follows Ignia's measured estimate from the first day of measured mode, instead of waiting behind a confidence bar.
• Fixed: the sign-in screen could flash once after an update, even though you were still signed in.
• Fixed: the day still in progress no longer counts as evidence in your maintenance estimate.
• Fixed: redoing onboarding no longer overwrites a measured target.
• Fixed: the Today header could clip at larger text sizes, and a column header in Train wrapped in Spanish.
```

**es-MX**
```
• ¿Llegaste a tu meta? Un toque en Cuerpo cambia Ignia a mantenimiento: tu objetivo pasa a las calorías que se ha medido que quemas, y los recordatorios de racha se callan.
• Tu objetivo de calorías ahora sigue la estimación medida de Ignia desde el primer día del modo medido, en vez de esperar detrás de una barra de confianza.
• Arreglado: la pantalla de inicio de sesión podía aparecer un momento después de una actualización, aunque seguías con la sesión iniciada.
• Arreglado: el día en curso ya no cuenta como evidencia en tu estimación de mantenimiento.
• Arreglado: repetir el onboarding ya no sobrescribe un objetivo medido.
• Arreglado: el encabezado de Hoy podía recortarse con texto grande, y un encabezado de columna en Entrenar se partía en dos líneas en español.
```

### What's New — 1.2.0 · SHIPPED 2026-08-19 as build **55** (submitted 08-15 with build 54), kept for reference

**Historical — the live release copy is the newest block above** (this named
1.2.3 as live until 2026-11-19; `STATUS.md` §1 has which version is). Written against App Store 1.1.0 / build 24
(uploaded 2026-08-07) → build 54, i.e. everything the public has not seen.
The machine-readable copy is **`store-assets/whats-new-1.2.0.json`**, which
`scripts/asc-swap-review-build.mjs --notes` uploads. This document stays the
source of truth for wording; if the two disagree, this one is right and the
JSON needs correcting.

**Two things are deliberately not claimed.** The Apple Watch complication
refresh and the Siri quick-add are both `BEHAVIOUR UNVERIFIED` in `STATUS.md` —
nobody has watched either work on a wrist — so they appear as "fixes" and are
promised to no reviewer. Guideline 2.3.1 is about accuracy, and a reviewer can
test a claim.

**en-US**
```
• Say what you ate. There's a microphone on the Add screen now — it turns your words into a logged meal, on-device when your language's model is installed.
• A calmer Add screen: one ranked list of the foods you actually eat, a pinned quick-add strip, and meals that file themselves into breakfast, lunch or dinner by the time of day.
• Your fast, on the Lock Screen — and in the Dynamic Island, counting while it runs.
• A wider home-screen widget, plus fixes to its quick-add button and to logging by Siri.
• Today now shows the maintenance calories Ignia has measured for you, and how far above or below them you are.
• A break in weigh-ins no longer rewrites what Ignia thinks you burn — and coming back to the scale can't send that estimate swinging.
• Goal pace tells you when your calorie floor won't allow the pace you picked, instead of quietly changing it.
• Streaks and weekly averages now count the days they claim to.
• The coach reads the full two weeks of meals it says it reads.
• Train speaks plainly: a labelled RIR scale, described set types, and a glossary.
• Apple Watch complication refresh fixes.
• Spanish fixes, including rate units that were still showing in English.
• Fixed: the email that confirms your account could land in spam. It now comes from ignia.fit.
```

**es-MX**
```
• Di lo que comiste. Ahora hay un micrófono en la pantalla de agregar: convierte tus palabras en una comida registrada, en el dispositivo cuando el modelo de tu idioma está instalado.
• Una pantalla de agregar más tranquila: una sola lista ordenada de los alimentos que de verdad comes, una tira fija de registro rápido y comidas que se archivan solas en desayuno, almuerzo o cena según la hora.
• Tu ayuno, en la pantalla bloqueada — y en la Dynamic Island, contando mientras corre.
• Un widget más ancho en la pantalla de inicio, además de correcciones a su botón de registro rápido y al registro por Siri.
• Hoy ahora muestra las calorías de mantenimiento que Ignia midió para ti, y qué tan por encima o por debajo estás.
• Una pausa en los pesajes ya no reescribe lo que Ignia cree que quemas, y volver a la báscula no hace que esa estimación se dispare.
• El ritmo de tu meta te dice cuándo tu piso de calorías no permite el ritmo que elegiste, en vez de cambiarlo en silencio.
• Las rachas y los promedios semanales ahora cuentan los días que dicen contar.
• El coach lee las dos semanas completas de comidas que dice leer.
• Train habla claro: escala de RIR etiquetada, tipos de series descritos y un glosario.
• Correcciones en la actualización de la complicación del Apple Watch.
• Correcciones en español, incluidas unidades de ritmo que seguían en inglés.
• Arreglado: el correo que confirma tu cuenta podía caer en spam. Ahora llega desde ignia.fit.
```

### What's New — 1.1.0 · SHIPPED, kept for reference


**Rewritten 2026-08-06** against `168e0394..fdcd92ed` — the range that TestFlight
**build 19** actually spans, i.e. everything since the live 1.0 build 7. The
2026-07-29 draft this replaces predated the Apple Watch work entirely and led
with the widget; the Watch app is the headline of this release and was missing.
Every bullet is backed by a commit and by a verification.

**Extended 2026-08-07 for BUILD 24**, which supersedes 19 as the binary under
review. The range grows to `168e0394..ebf60dcb` and the delta is exactly one
user-visible iOS change — `ebf60dcb`, writing a food in yourself — so exactly
one bullet was added. Two things in that range are deliberately NOT described:
`049e5af2` (the widget render fix) is Android-only, and `b8306f9f` (the update
banner) landed *after* build 24 was uploaded and reaches these users over the
air, so claiming it would promise something the binary does not contain.

**The machine-readable copy is `store-assets/whats-new-1.1.0.json`**, which
`scripts/asc-swap-review-build.mjs --notes` uploads. This document stays the
source of truth for wording; if the two disagree, this one is right and the
JSON needs correcting.

**en-US**
```
• Ignia on your wrist — an Apple Watch app and a face complication showing the calories and protein you have left, plus Lock Screen widgets on iPhone
• Home-screen widget — today's calories and protein at a glance
• Apple Health now imports steps and active energy, and your activity level corrects itself from what you actually did
• Writing in a food yourself is now one tap from the top of the Add screen, and a search that finds nothing offers to add what you typed
• Sign in with Google or Apple and connect it to the account you already have — no more accidental second account
• Meal reminders can each be turned off on their own
• One stray weigh-in no longer drags your weight trend
• Refine Targets reliably loads your latest weight
• Dates now follow the app's language instead of the phone's
• Editing a workout template keeps its clusters, cues and progression
• Body measurements no longer vanish while you type, and can be edited after saving
• Rate Ignia without leaving the app
```

**es-MX**
```
• Ignia en tu muñeca: app para Apple Watch y complicación en la carátula con las calorías y la proteína que te quedan, más widgets en la pantalla bloqueada del iPhone
• Widget en la pantalla de inicio: tus calorías y proteína de hoy de un vistazo
• Apple Health ahora importa pasos y energía activa, y tu nivel de actividad se corrige solo según lo que de verdad hiciste
• Escribir una comida tú mismo ahora está a un toque desde arriba en la pantalla de añadir, y una búsqueda sin resultados te ofrece añadir lo que escribiste
• Inicia sesión con Google o Apple y conéctalo a la cuenta que ya tienes: se acabaron las segundas cuentas por accidente
• Cada recordatorio de comida se puede apagar por separado
• Un pesaje fuera de rango ya no arrastra tu tendencia de peso
• Refinar objetivos carga tu peso más reciente de forma confiable
• Las fechas siguen el idioma de la app, no el del teléfono
• Editar una plantilla de entrenamiento conserva sus clusters, claves y progresión
• Las medidas corporales ya no desaparecen mientras escribes y se pueden editar después de guardarlas
• Califica Ignia sin salir de la app
```

| Bullet | Commit(s) | Verified |
|---|---|---|
| Apple Watch app + complication + Lock Screen | `fa0223b6`, `8cc2ba39`, `360662eb` | **on a paired watch, 2026-08-06** — face refreshes after a meal without launching the watch app |
| Widget | `79e9fbff`, `d166a216` | on a physical iPhone, TestFlight build 13 |
| Health activity import + activity-informed TDEE | `4a84dc64`, `2d1e22d6`, `dc009ae4` | — |
| Account linking | `aa8febde` | — |
| Per-reminder switches | `6bae19cd` | — |
| Weigh-in outlier rejection | `946e7250` | — |
| Refine Targets / `dailyWeights` client half | `4f91b1f0` | — |
| Date localization | `5028a9e8` | — |
| Template editor keeps clusters/cues/progression | `e47fd366` | component test |
| Body measurements | `62200d8c` | component test |
| In-app rating prompt | `84898243` | — |

**Both 2026-07-29 QA gates are now cleared** — the widget ran on a physical
iPhone (build 13) and the Watch app on a real watch (build 19), so neither
bullet is a promise against an unrun feature any more.

**Deliberately NOT claimed:** photo scan (off — the production EAS profile sets
`EXPO_PUBLIC_FEATURE_PHOTO_SCAN=0`), anything Pro or purchasable
(`PRO_ENABLED=false`), the manual food-entry rework (merged **after** build 19,
so it is not in this binary), and Apple Health *sync* itself — that shipped in
1.0 and is already live, only the activity import is new here. The
password-reset email rebuild (`6cf63df3`) is server-side and already in effect
for 1.0 users, so it is not app release news.

### Submission-gating fields — 1.2.0 (read from ASC 2026-08-15; 1.2.0 has since RELEASED as build 55)

| Field | Value | Why |
|---|---|---|
| Attached build | **54** | a version with no build attached cannot be submitted; 1.1.0 had none for two weeks |
| `usesIdfa` | **`false`** — set by `scripts/asc-release-version.mjs` on every version since 1.2.3; see the note below | no ads and no attribution SDK, so the honest answer is false |
| Export compliance | declared on the build: `usesNonExemptEncryption=false` | set per-build, not per-version — a new build re-asks |
| Demo account | `review@ignia.fit`, required | ASC carries it forward; never point Review at `demo@ignia.fit`. Re-confirmed verified, enabled and seeded before submitting 1.2.0 |
| Release type | **`AFTER_APPROVAL`** on every version 1.1.0 → 1.2.3 (ASC API, read 2026-09-17) | This row said `MANUAL`, "changed for 1.2.0", until 2026-09-17 — it was flipped back before 1.2.1 (see *Applied status*: 1.2.1 auto-released 2026-08-24), and every version since ships the instant Review passes. Re-read with `node scripts/asc-client.mjs` before timing a promotion around a release |

✅ **RESOLVED 2026-08-19.** `usesIdfa` was PATCHed to `false` on the 1.2.1
version before submitting and ASC accepted it (`PATCH /v1/appStoreVersions/<id>`
with `attributes.usesIdfa`). The separate `/idfaDeclaration` sub-resource is
**gone** — it 404s — so the field lives on the version itself now. (A note
here recorded that 1.2.0 was accepted with `usesIdfa: null`; it asked to be
deleted once the explicit `false` was confirmed to work, which the table row
above and the 1.2.3 read-back confirm — deleted 2026-09-17.)

### Screenshots on file — RE-SHOT 2026-12-18 (v3) in `store-assets/out/`; on ASC 1.2.13 (next binary), live 1.2.12 holds the 2026-11-08 set

> **v3 is on 1.2.13** (id `d736f772…`, en-US + es-MX, 5 each, uploaded
> 2026-12-18 after 1.2.12 went live: additive, reordered, old copies deleted).
> It goes live with the next iOS binary. History: 1.2.12 (id `30305a82…`) was submitted with the
> 2026-11-08 frames while `WAITING_FOR_REVIEW`; ASC refuses any screenshot
> write on a version in review (2026-12-18: `POST /v1/appScreenshots → 409 …
> Can't Create Screenshot while Waiting For Review`; nothing was deleted).
> Upload v3 to the next editable version, ADDITIVELY first (old + new ≤ 10),
> order new first, then delete the old ones. ASC also refuses edits on
> `READY_FOR_SALE`. **Play** (en-US, its only listing) took v3 on 2026-12-18:
> `store-assets/play/phone-01..05.png` from `scripts/play-store-assets.mjs`,
> replaced in one edit (deleteall + 5 uploads, list verified, committed); a
> listing change goes through Play review and restarts a release review in
> flight (see §3 bullets).

v3 (2026-12-18): same five screens and captions, from a Release simulator build
of `main` @ `548722267` (1.2.12, `EXUpdatesEnabled=false`) on an iPhone 16 Pro
Max simulator (iOS 27.2), dark, signed in as the capture account
`ux-test@ignia.fit` (seeded `--reset --any-hour`, `--locale es-PR` for es, so
the Spanish frames show Spanish lift names; reseeded English afterwards). es
frame 3 searches "pechuga de pollo"; USDA food names stay English (data). Shot
with `store-shots.yaml`'s steps through the ux-s25 runner, with one addition:
**Today is shot after a tab round-trip**, because on a cold launch the ring's
"kcal left" caption renders at a fraction of its size (an app bug, seen on two
separate launches 2026-12-18; a re-render draws it right). Frame 01 (en, es) was
recomposited later that day from a cold-launch retake with the app fix
(b4eb3a765). The v3 caption was already full size, so it moves by about 1 px. Play
en-US got the recomposited set the same evening (edit 16967010908022058498).

v2 (2026-11-08):

What changed from the 2026-09-05 set, which looked flat: dark theme throughout
(ADR-0014, dark leads), and the whole phone drawn in a bezel with a Dynamic
Island over an ember glow, where v1 bled a light capture off the bottom of a
black canvas. The caption copy is unchanged; `*…*` in the `SHOTS` list marks
the coral words. The frames: Today with a part-logged day; Train with two sets
ticked, PR badges and a rest timer (v1 showed every rep as 0); the food search
with the keyboard down (v1's keyboard covered half the frame); Trends; and
**Body's weight trend as frame 5**, replacing Settings. es-MX now carries real
Spanish captures (v1 used the English ones). Exercise and USDA food names stay
English, because that is the data.

Source: `store-assets/out/{en,es}/`, captured on an iPhone 16 Pro Max simulator
(iOS 27.0) from a Release simulator build of `main` @ `e0a68262` with
`.maestro/capture/store-shots.yaml`. **Seed with `--reset --any-hour`** first:
without `--any-hour`, a run before 07:40 gets an empty Today.

The table below is the 1.2.0–1.2.2 record, kept for the watch slots:


| Locale | `APP_IPHONE_67` | `APP_WATCH_SERIES_10` |
|---|---|---|
| en-US | 5 | 2 |
| es-MX | 4 | 2 |

Watch order is deliberate — **`watch-app-46mm` first, `watch-complication-46mm`
second**. The lead screenshot carries the most weight and App Review wants the
app itself, not a face. Order is not upload order: set it with
`PATCH /v1/appScreenshotSets/{id}/relationships/appScreenshots`, passing the
ids in the order you want.

**The Apple Watch set is new in 1.1.0 and was the last hard blocker** — the app
ships a watchOS app from build 19 on, and Apple will not take the version
without watch screenshots. The enum is `APP_WATCH_SERIES_10` (46mm, **416 × 496
exactly**); a capture of any other size is rejected by size, not resized. Other
valid watch types are `APP_WATCH_ULTRA` (410 × 502), `APP_WATCH_SERIES_7`
(396 × 484), `APP_WATCH_SERIES_4` (368 × 448) — one type is enough.

Upload path is scripted, not manual: `uploadScreenshot(setId, buffer, fileName)`
in `scripts/asc-client.mjs` (reserve → PUT → commit → poll). **`COMPLETE` on
`assetDeliveryState` is the only proof it worked** — the POST returns 200 long
before Apple has processed the image.

**#46 has partial evidence now.** The `watch-app-46mm` capture is the watch
app's own screen at 46mm in English, and it renders clean — nothing clipped,
progress bar full width, text centred. **40mm and Spanish remain unverified**,
so #46 stays open; this closes one of its four cells, not the issue.

One quality gap, not blocking: **es-MX carries the English captures** — the
numbers render in English ("712 kcal left"). Not a rejection risk, but Spanish
captures belong there; the raw-capture convention is
`store-assets/raw/{en,es}/` (git-ignored).

### Review notes
```
All features in Ignia are free. There is no subscription, no paywall, no
gated content and nothing to buy.

Account deletion is available in-app: Settings → Delete account.

Demo account: **`review@ignia.fit`** — set in the dedicated *Demo Account*
fields, not in the notes body.
```

### The two accounts — do not mix them up

| Account | Used for | Set where |
|---|---|---|
| **`review@ignia.fit`** | **App Review signs in here.** Always. | ASC → App Review Information → Demo Account name/password |
| `demo@ignia.fit` | Screenshot captures only | nowhere in ASC |

App Store Connect carries the demo-account fields forward to each new version
automatically, so `review@ignia.fit` stays set without anyone re-entering it —
verified on both 1.0 and 1.1.0. **If it ever needs changing, change it on the
version, not by swapping which account is seeded.**

**The password is deliberately not written down here. This repository is
public**, and a committed password would hand anyone the account App Review
signs in with. It lives in the password manager and in ASC's own field, which
is private to Apple.

Keep both accounts populated with `scripts/seed-demo-account.mjs` (21 days of
logs, a 28-day weight trend, five training sessions). It overwrites in place
rather than stacking a second history:

```sh
node scripts/seed-demo-account.mjs --email review@ignia.fit --reset --force
node scripts/seed-demo-account.mjs --email demo@ignia.fit --reset
```

`--force` is needed for the review account because it predates the script and
carries hand-made rows the guard refuses to touch unasked.

A missing or non-working demo account is a common avoidable rejection, so
verify sign-in on a fresh install before submitting.

---

## 2. Spanish (es-MX) — APPLIED

The es-MX localization **already existed and was filled with the English
copy** — Spanish-locale users were being served an untranslated listing. That
was a live defect, not a missing nice-to-have. Now fully translated.

ASC has no `es-PR` option, which is why the store language is **Spanish
(Mexico) — `es-MX`**; it serves Puerto Rico and the wider LatAm audience. The
in-app locale stays `es-PR`; only the store listing language differs.

Mechanics, if you ever edit these by hand: on **App Information** and on the
**1.1.0 version page**, switch the language dropdown (top right of each
section) from *English (U.S.)* to *Spanish (Mexico)*, then **Save each page
separately** — the two pages have independent Save buttons, and switching
language without saving discards the edits.

### Nombre — 23/30
```
Ignia: Calorías y Pesas
```

### Subtítulo — 26/30
```
Macros que se ajustan a ti
```

### Texto promocional — 166/170
```
Tu meta de calorías no debería ser una adivinanza. Ignia aprende tu metabolismo real de tu tendencia de peso y la ajusta — y registra tus pesas. Gratis, sin anuncios.
```

### Palabras clave — 96/100 · sin espacios
```
tdee,proteina,contador,dieta,gimnasio,ayuno,codigo,barras,peso,comida,fuerza,carbohidratos,grasa
```
96/100. `pesas` was dropped because it now sits in the Spanish app name, and
`calorias` / `macros` are covered by the Spanish name and subtitle.

### Descripción
```
Ignia es un contador de calorías y macros que se adapta a tu cuerpo — y
registra tus entrenamientos en la misma app. Todo es gratis. Sin anuncios,
sin suscripción, sin funciones bloqueadas.

POR QUÉ ES DIFERENTE
La mayoría de las apps te dan un número de calorías fijo y nunca lo cambian.
Tu cuerpo no es fijo. Ignia aprende tus calorías de mantenimiento reales de
tu propia tendencia de peso y ajusta tus metas sobre la marcha, para que el
progreso no se estanque. Y a diferencia de otras apps de macros, trae un
registro de pesas completo — no necesitas una segunda app para el gimnasio.

REGISTRA UNA COMIDA EN SEGUNDOS
• Escanea el código de barras
• Busca en USDA FoodData Central y Open Food Facts
• Escríbelo en lenguaje natural
• Usa un preset guardado, comida propia o receta

METAS QUE TE SIGUEN EL PASO
• Recalibradas con tu tendencia de peso real, no con una fórmula de una vez
• Resumen semanal, presupuesto de calorías y proyección de peso
• Metas de proteína, carbohidratos y grasa
• Un coach con IA que lee tus propios registros

ENTRENA, NO SOLO COMAS
• Plantillas de entrenamiento con series, repeticiones y RIR
• Sugerencias automáticas de progresión
• Calculadora de discos y generador de calentamiento

TAMBIÉN INCLUYE
• Cronómetro de ayuno intermitente
• Peso, medidas y estimado de grasa corporal
• Importa desde MyFitnessPal, Lose It! o Cronometer
• Exporta todo a CSV cuando quieras
• Español (Puerto Rico) e inglés completos

TUS DATOS SON TUYOS
Sin anuncios. Sin venta de datos. Exporta o borra tu cuenta desde la app.

Ignia no es un dispositivo médico y no da consejo médico.
```

### Novedades — 1.1.0 · SHIPPED, kept for reference (the live es-MX copy is the newest What's New block; this named a version until 2026-11-19)

Same gating as the English block above: if the widget or Health bullets are
cut there, cut them here too, or the two localizations claim different builds.

```
• Widget en la pantalla de inicio — tus calorías y proteína de un vistazo
• Apple Health ahora importa pasos y energía activa, y tu nivel de actividad se corrige según lo que realmente hiciste
• Un pesaje atípico ya no arrastra tu tendencia de peso — se ignoran los valores fuera de rango
• Refinar metas carga tu peso más reciente de forma confiable
• Cada recordatorio de comida se puede desactivar por separado
• Las fechas ahora siguen el idioma de la app, no el del teléfono
• Califica Ignia sin salir de la app
• Correos de restablecimiento de contraseña rehechos
```

The date-localization bullet matters most to this audience: it is the bug
where a Spanish-language user saw English weekday and month names throughout
the app because the formatter read the phone's locale rather than the app's.

---

## 3. Screenshots

### Why they need replacing
The current set predates the positioning this listing now uses. Two problems:
it doesn't say **free** anywhere, and it doesn't lead with the two things that
actually differentiate Ignia (adaptive targets, a real training log). A store
visitor decides from the first two frames, before reading a word of the
description.

### This costs zero EAS builds
The current set is shot on the iOS simulator by `.maestro/capture/store-shots.yaml`
(see *Screenshots on file* above): a local Release simulator build, no EAS
quota. The fallback still works: an iPhone with the App Store build installed,
Volume-up + side button, then AirDrop.

### Required sizes
Apple needs **one** set; it downscales for smaller devices.

| Display | Pixels (portrait) | Devices |
|---|---|---|
| **6.9"** (upload this) | **1320 × 2868** | iPhone 16 Pro Max / 15 Pro Max class |
| 6.5" (fallback) | 1242 × 2688 | iPhone 11 Pro Max / XS Max class |

A native screenshot from a current iPhone is already the right pixel size — do
not scale or crop it. Max 10 per localization; 3–5 well-chosen beats 10.

### Shot list — order is the pitch
The first two are what most visitors see without scrolling. Both differentiators
must land there.

| # | Screen | Caption (EN) | Caption (ES) |
|---|---|---|---|
| 1 | Today — rings with the adaptive target visible | **Your target moves because your body did** | **Tu meta cambia porque tu cuerpo cambió** |
| 2 | Train — a session in progress, sets/reps/RIR | **The only macro tracker with a real lifting log** | **El único contador de macros con registro de pesas** |
| 3 | Food search or barcode result | **Log a meal in about five seconds** | **Registra una comida en unos cinco segundos** |
| 4 | Trends — weekly insights + weight projection | **See where the week actually went** | **Mira a dónde se fue la semana de verdad** |
| 5 | Body — the weight trend toward the goal (Settings until 2026-11-08) | **Every feature. No subscription. No ads.** | **Todas las funciones. Sin suscripción. Sin anuncios.** |

Captions are burned into the image, not an ASC field. Drop the raw captures in
`store-assets/raw/<locale>/` and run `node scripts/store-screenshots.mjs` — it
composites the caption band from the table above onto the brand canvas at
exactly 1320 × 2868. Editing copy means editing this table *and* the `SHOTS`
list in that script, then re-running it. See `store-assets/README.md`.

### Capture checklist
- [ ] Signed in as a demo account with **realistic, populated data** — empty
      rings and a blank history sell nothing
- [ ] **No PII**: no real name, no personal email, no owner account
- [ ] Full battery / clean status bar if you care about polish
- [ ] Dark or light consistently across the set — don't mix
- [ ] Capture the Spanish set too, with the app language switched to es-PR
- [ ] No feature visible that §0 says isn't claimable

---

## Standing submission rules (moved verbatim from `STATUS.md` §5, 2026-09-17)

Carried over from the two 1.0 rejections. Permanent, not a checklist to do once.

- **Both accounts are the LLC** (Apple since 08-25, Play org account
  `6598754086801415923` since 08-26). Guideline 5.1.1(ix) prefers a legal
  entity for health apps that touch HealthKit; that accepted risk is retired.
- **Always hand Apple `review@ignia.fit`** in the Demo Account fields — it is
  pre-verified and seeded. A fresh account is walled out by the
  email-verification gate. Never point them at `demo@ignia.fit` (screenshots
  only). Confirm it can still write before submitting.
- **Notes for Review must name the specific changes.** Generic text gets rejected
  under 2.3.1.
- **Do not advertise a feature that is `BEHAVIOUR UNVERIFIED`.** The watch
  complication and Siri quick-add are deliberately claimed to no reviewer.
- **`supportsTablet` stays `false`.** Flipping it obliges an iPad design pass
  *and* iPad screenshots — more rejection surface, not less.
- **Keep `NSPhotoLibraryUsageDescription`.** A *missing* purpose string is an
  automated ITMS-90683 rejection; an extra one is never punished.
- **Privacy labels must match reality.** App Store App Privacy, published 2026-12-18 from the code inventory: all
  *linked to you*, no tracking. Name, email, user ID, device ID, health, fitness, crash data, other diagnostic data and
  performance data (Sentry, uid-tagged; 20% traces) for app functionality; customer support (in-app feedback + email)
  for app functionality; product interaction (per-account daily usage counters, `usageEvents`) for analytics. NOT
  declared, by Apple's definition of "collected": meal photos (analysed by Gemini in real time, never stored), coach
  questions (not stored), audio (the OS speech service). Change it when the code changes; edits publish at once (no
  review), through App Store Connect's web UI only (no public API). **Play Data safety**, sent for review 2026-12-18
  (API `applications.dataSafety`, CSV from the console's Export, re-export matched): collected, none shared (Gemini and
  Sentry are service providers), all encrypted in transit, deletable: name, email, user IDs, health, fitness, device or
  other IDs (as before); added crash logs + diagnostics (app functionality, required), app interactions (analytics,
  required), other user-generated content (feedback + coach questions; optional), photos (meal scan; optional,
  processed EPHEMERALLY: Play wants ephemeral data disclosed, though it is not shown on the listing; Apple does not).
- **A submitted version's build is frozen.** Swapping it is cancel → re-point →
  resubmit (`scripts/asc-swap-review-build.mjs`), the cancel is irreversible, and
  it has cost ~19h of queue position once and ~4h once.
- **On Play, sending ANY listing change while a release is in review restarts
  that review** (measured 2026-09-07). Bundle listing changes with the release
  submit, or hold them until the release lands.

## 4. Post-change checks

- [ ] Promotional text live on the listing (no review needed — verify within
      ~15 min)
- [ ] Keyword field has **no spaces** after commas (spaces waste characters)
- [ ] Every character count in this file still holds after any edit
- [ ] Spanish localization saved and complete — a half-filled localization
      renders worse than none
- [ ] Support URL resolves: <https://ignia.fit/support>
- [ ] Marketing URL resolves: <https://ignia.fit/download>
- [ ] Demo account filled into review notes and **verified working** in a
      fresh install
