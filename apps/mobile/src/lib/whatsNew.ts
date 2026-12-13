import AsyncStorage from '@react-native-async-storage/async-storage';
import type Ionicons from '@expo/vector-icons/Ionicons';
import type { I18nKey } from '@/i18n';
import { PROTEIN_ICON } from '@/theme';

// Bump this when there's something new worth a one-time banner on Today.
// Mirrors the PWA's WHATS_NEW_VERSION pattern: the banner shows until the
// user dismisses it, then the seen version is stored so it stays hidden until
// the next bump. Device-local (AsyncStorage), like the reminder prefs.
// Suffixed because the copy changed twice in one day: the first 2026-08-07
// value shipped without the home-screen widget, which was still unverified on
// Android at the time. Anyone who already saw and dismissed that one needs to
// see the corrected copy, and equality against the stored value is the only
// thing that decides it — so the string just has to differ, not parse as a date.
// Bumped for the mobility ship. The first mobility OTA deliberately did NOT
// bump — it only extended the meal-text copy, on the same-day precedent that a
// re-bump nags whoever dismissed the banner hours earlier. This one is a
// judgement the owner made explicitly: a new way to log a whole category of
// work is worth re-firing for, where a bug fix was not. The body leads with
// mobility and keeps a condensed meal-text paragraph, because anyone who
// dismissed the earlier banner never read that part either.
// Bumped for the Trends water card (#115 §3, 2026-08-30). Milestones shipped
// two days earlier and deliberately did NOT bump — a banner announcing a record
// is the forward pressure that feature is built to avoid — so the copy leads
// with water and says nothing about them.
// Bumped 2026-09-01 for the rest-timer change: the countdown now follows the
// set that is COMING (short inside a cluster, long after its last mini), and an
// exercise can carry its own mini-set rest. A behaviour every lifter feels on
// the next session is worth one banner.
// Bumped 2026-09-03 for 1.2.2 (vc 44 / build 63): the owner wants the banner
// to announce the new icon, the dark launch screen and Health Connect on
// Android to everyone automatically. Published as an OTA on the NEW runtimes
// so it fires on the second launch after the store update.
// Bumped 2026-09-04, on the owner's explicit instruction, for the photo-scan
// outage. This one is unlike every bump above it: the others announced
// something gained, this one tells people something they already noticed is
// fixed. Scanning returned `429` from the AI provider on every call from
// 2026-08-30 — five days — and the app blamed the user's photograph the whole
// time, so anyone who tried has a concrete memory of it failing and no way to
// know it works again. A banner is the only channel that reaches them: an OTA
// carries no store release notes.
// NOT bumped 2026-09-04 (second OTA of the day: the onboarding-redo overwrite
// and the in-progress-day TDEE fix). Recorded because a non-bump is a decision
// here, and the owner asked for the banner "if needed". Three reasons it was
// not: (1) `2026-09-04-scan-fixed` above shipped hours earlier and users see a
// banner on their SECOND launch, so most have not reached it — a re-bump would
// replace a message they never saw, and that message is the one the owner
// explicitly asked for; (2) the same-day re-bump precedent already recorded
// above (the first mobility OTA declined for exactly this reason: it nags
// whoever dismissed the banner hours earlier); (3) what a user would notice is
// their calorie target moving ~2%, UPWARD, and stopping its daily sag — the
// benign direction. The onboarding half is invisible unless you re-run the
// wizard. If the target move does draw questions, the banner is the channel —
// bump then, with copy about the target, not about the bug.
// NOT bumped 2026-09-04 (third OTA of the day: the 70% reliability cliff — a
// measured estimate now governs from the moment measured mode opens, instead of
// waiting for 70% logging completeness). The note directly above says "if the
// target move does draw questions, the banner is the channel — bump then". It
// has not, and this change is a weaker case for a banner than that one was, on
// a fact measured before publishing: it moves EXACTLY TWO of 22 accounts with
// logs (`review@` +144, one real user −140). The other twenty see byte-identical
// numbers, because they are custom mode, carry no seed, or have no measured
// estimate at all.
//
// So a bump would fire a banner at twenty people about something that changed
// nothing for them, and — the deciding half, same as the second OTA above —
// `2026-09-04-scan-fixed` went out hours earlier and users see a banner on their
// SECOND launch, so most have not reached it yet. Re-bumping would REPLACE a
// message they never saw, and that message is the one the owner explicitly
// asked for.
//
// It does not help the one user it could help, either. A global banner saying
// targets adapt sooner cannot explain a specific −140 on a specific account;
// that is `recalibrationDigest`'s job, and it declines here because that
// account's `ci95Tdee` is null. That silence is a known, accepted cost recorded
// in `targets.ts` — a banner is not the fix for it, and pretending otherwise
// would be worse than leaving it visible.
// NOT bumped 2026-09-05 (maintenance mode + the post-OTA sign-in flash fix).
// The flash fix is a bug fix with no user-visible surface on a healthy launch.
// Maintenance mode reaches only an account whose weight trend has crossed its
// own goal, and it announces itself IN PLACE — the card on Body, in the slot
// the goal-reached prompt vacates. A banner to everyone would read "when you
// reach your goal you can…", which is exactly the forward-looking pressure
// `milestones.ts` and UX_AUDIT §S12 keep out of this app. Same precedent as
// the milestones non-bump above.
// Bumped 2026-09-15 for the progression engine (ADR-0038): every clustered
// lift on Train now carries a call for the next session (add load / hold /
// repeat) with its reason, a "Next session" line under each template, and
// weekly cluster chips. A lifter sees new UI on the next Train-tab open, so
// the banner explains what the words mean — and says plainly that an invalid
// read means "repeat", not "you did it wrong".
// Re-bumped the same day, on the owner's instruction, when the banner became
// a full screen (`app/whats-new.tsx`): the notes are the same release, but
// whoever dismissed the CARD never saw the screen, and the owner wants it
// seen. The same-day re-bump precedent above still stands for bug fixes;
// this is a new surface, not a second copy of the same one.
// Bumped 2026-09-16 for ADR-0039 + ADR-0040. This one is not announcing a
// gain — it is getting ahead of a loss that is not one. Once the OTA lands,
// every clustered lift reads "Calibrating — 0 of 3 valid sessions logged" and
// makes no load call, because the rep band is now DERIVED per lift from reads
// at the new RIR 0 standard and the 706 pre-cutoff sets are deliberately
// excluded from deriving it. That is the ADR working as designed, and it is
// indistinguishable from data loss to anyone who was not told. The precedent
// this follows is the 2026-09-01 rest-timer bump ("a behaviour every lifter
// feels on the next session is worth one banner"), not the bug-fix non-bumps:
// the screen is the only channel an OTA has, and the thing it has to say is
// "this is supposed to look like that".
// Bumped 2026-09-17 for ADR-0041 plus the rest-pause fix. Two bumps in two days
// because the 09-16 banner shipped in OTA `478e00b4` and said nothing about
// either: ADR-0041 rearranges the whole Train tab, and the rest fix changes a
// duration every lifter feels on the very next set. Both clear the bar this file
// already set on 2026-09-01 — "a behaviour every lifter feels on the next session
// is worth one banner" — and neither is a bug-fix non-bump.
// The catalog going back to an inline list is deliberately NOT announced: the
// sheet it reverts was never in a shipped build, so for a user nothing changed.
// NOT bumped 2026-09-21 (the verify-email resend copy). A clear bug-fix
// non-bump, and the closest precedent is the 2026-09-04 scan-fixed bump that
// went the OTHER way — so the difference is worth stating. That one earned a
// banner because five days of failures gave users "a concrete memory of it
// failing and no way to know it works again". This one has no such cohort:
// Firebase Auth's throttle only answers a resend tapped seconds after the
// automatic sign-up send, inside a window most users never enter, and the
// production log shows it reaching exactly one account. The people it did hit
// are mid-signup and have not reached a Today banner at all — the screen this
// fires on is one they see after onboarding. A banner would announce a wrong
// error message to thousands who never saw it.
// Bumped 2026-09-28 for the S18 audit ship. Clears the bar this file set on
// 2026-09-01 three times over: Undo on a deleted meal, edit/delete of a past
// weigh-in and metric water are new surfaces a user meets on the next open,
// not corrections to something that was already wrong. The 30-odd accessibility
// and bug fixes in the same OTA are deliberately NOT listed — a banner is not
// a changelog, and a VoiceOver user finds the roles by using them.
// NOT re-bumped later the same day for the remaining-S18 OTA (tap-to-log +,
// Coach/Milestones on a native stack, History paging). The + change is the
// first thing every user meets, so it clears the 2026-09-01 bar — but the
// 09-28 banner above shipped hours earlier and fires on the SECOND launch, so
// most users have not reached it yet. This is the first-mobility-OTA case
// exactly: the ITEMS are extended (`whatsNew.fab` leads the list) and the
// version is left alone, so whoever has not yet seen the screen sees all four
// rows and whoever dismissed it is not nagged twice in one day.
// Bumped 2026-10-02: a logged meal's time is editable — a new control on the
// entry sheet that nobody would find by accident. The same OTA's workout fix
// (set edits no longer lost to a restart mid-session) is a correction and is
// deliberately not listed, by the same rule as the 09-28 a11y fixes above.
// Bumped 2026-10-03: the Time row is on every add and takes a typed time, and
// entries carry a note. Same-minute rows now keep their logged order — a
// correction, so not listed.
// Bumped 2026-10-04, on the owner's instruction, for "Scan meal" in the food
// sheet's More ways list. Since the 09-28 tap-to-log change the camera was
// reachable only by holding +, and the owner could not find it — the people
// who stopped scanning since are exactly who this has to reach. The 10-03 rows
// are KEPT, against this file's rewrite-the-list rule: they are one day old
// and fire on the second launch, so many users have not seen them yet, and a
// bump would otherwise erase them unread.
// Bumped 2026-10-07 for the progression rules (ADR-0044). The 09-16 bump's
// reasoning again: every lifter meets it on the next session, and "Calibrating"
// disappearing in favour of a call on every lift reads as a different engine —
// which it is. The 1.2.5 rows are KEPT (one day live; the 10-04 precedent).
// Bumped 2026-10-11 for supersets: a new way to run a template, a new control
// in the editor, and drafts on the Train tab that do nothing until the lifter
// activates one — none of it findable by accident. The 10-07 progression row is
// KEPT (four days live, fires on the second launch); the older three go.
// Bumped 2026-10-12 for Train UX round 2, a day after the supersets bump, and
// the list KEEPS the supersets item — deliberately against "the previous
// release's items do not carry over". Two reasons: (1) a banner shows on the
// SECOND launch, so most people have not reached yesterday's yet; replacing it
// would drop supersets for them; (2) yesterday's progression copy promised an
// "Update and finish" button that no longer exists (Finish now asks "Update
// {template}" / "Keep original" and also covers lifts added or removed), so
// leaving it up would describe the wrong button. Whoever dismissed it hours ago
// sees supersets twice — the accepted cost. The lock-screen Done set is NOT
// listed: this copy also reaches old binaries by OTA, where it does not exist;
// the store release notes carry it.
// Bumped 2026-10-15 for Program v2.1: four things every lifter meets on the
// next session or the next look at Settings/Trends — the effort target the
// engine now judges at, the dumbbell step, the deload card, Zone 2 on Trends.
// The supersets item goes: four days live, past its second-launch window.
// Bumped 2026-10-20, on the owner's explicit instruction, for evening hunger
// (a new row on Today every user meets) and the Finish RIR check now covering
// unticked sets with reps. The Program v2.1 items go: five days live, past
// their second-launch window.
// NOT bumped 2026-11-19 (the UX_AUDIT §S24 standards sweep: visible field
// labels, units, 44/48 targets, corrected copy, the "plate #" template fix).
// Every item is a repair to something already on screen; nothing is gained
// that a banner could name. The activation changes that follow it are the bump.
// Bumped 2026-11-19 for the activation batch (UX_AUDIT §S24 batch 1): the
// tracker switches in Settings are findable by nobody who is not told, and the
// one-time reminder card on Today is new to every account with reminders off.
// The evening-hunger items go: a month live. The verification change and the
// first-meal card are NOT listed: neither reaches an account that can read this.
// NOT re-bumped later the same day for the legibility batch (Trends answers
// first, Training settings only for accounts with a template, one name per
// concept). The banner above went out hours earlier and fires on the second
// launch; the answer card is the first thing on Trends and needs no notice.
// NOT re-bumped for the Train batch either (same day), but its row is ADDED
// to the list below — the 09-28 precedent: whoever has not opened the screen
// yet reads all three, and nobody is shown it twice in one day. The row is
// there because a control moved: kg | lb left the card for the ⋯ menu.
// NOT re-bumped 2026-11-20 for the market-gaps batch; "Log again…" joins the
// list (the banner is under a day old). The Hevy / Strong import is not
// listed: it is for someone arriving, and they have not seen a banner yet.
// NOT bumped 2026-11-20 for the leftovers batch, and no row added: corrected
// copy, a decimal keypad, a taller row, cues in a sheet, a meal name on a row.
// Repairs to what is already there.
// Bumped 2026-11-20 for protein-first mode: a switch in Settings that nobody
// finds unless told, and the first thing here made for someone on a GLP-1
// medication. The reminder card's row goes (the card announces itself); the
// tracker switches, Log again and the Train row stay, a day old.
export const WHATS_NEW_VERSION = '2026-11-20-medication';

const KEY = 'whatsNew.seen';

export async function getWhatsNewSeen(): Promise<string | null> {
  return AsyncStorage.getItem(KEY);
}

export async function markWhatsNewSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, WHATS_NEW_VERSION);
  } catch {
    // Storage unavailable: the screen reappears next launch, a nuisance
    // rather than a fault. Same stance as the tour's flag.
  }
}

/**
 * The release notes as DATA — icon plus two dictionary keys per item, so the
 * screen reads in whichever language the phone does and the list is three
 * rows, not a paragraph. Rewrite this list with every `WHATS_NEW_VERSION`
 * bump; the previous release's items do not carry over.
 */
export type WhatsNewPlatform = 'ios' | 'android';

export interface WhatsNewItem {
  icon: keyof typeof Ionicons.glyphMap;
  titleKey: I18nKey;
  bodyKey: I18nKey;
  /** A body for one platform, where the shared one names something only the
   *  other has (S25 R2 SET-10: an iPhone read about the Android widget). */
  bodyKeyFor?: Partial<Record<WhatsNewPlatform, I18nKey>>;
  /** The item is shown on these platforms only; absent, on both. */
  only?: WhatsNewPlatform;
  /** Where the feature lives, as a link under the body (S25 r6 SET-10):
   *  "Settings → Medication" was plain text a reader had to go and find. */
  /** `labelKeyInSettings`: the label when the screen was opened from
   *  Settings, where "…in Settings" says where the reader already is
   *  (S25 r24 WN-5). */
  /** `onWhenProteinFirst`: said instead of the link while Protein first is
   *  already in effect (the setting, a plan or a trip): "Turn on Protein
   *  first" offered what was already on (UX r2 ignia-p-whats-new-U-OTHER-1). */
  link?: { labelKey: I18nKey; labelKeyInSettings?: I18nKey; href: WhatsNewHref; onWhenProteinFirst?: I18nKey };
}

/** Where a What's new link goes. `/add` is Today with its add sheet open
 *  (S25 r23 WN-3), the `openAdd` nonce every Log button uses. */
export type WhatsNewHref = '/medication' | '/settings' | '/add';

export const WHATS_NEW_ITEMS: readonly WhatsNewItem[] = [
  {
    icon: 'medkit-outline', // the Medication page's own glyph (S25 r12 SET-6)
    titleKey: 'whatsNew.medication.title',
    bodyKey: 'whatsNew.medication.body',
    link: { labelKey: 'whatsNew.medication.link', href: '/medication' },
  },
  // A link like its neighbours (S25 r23 WN-3): the one item without one.
  {
    icon: 'document-text-outline',
    titleKey: 'whatsNew.labelScan.title',
    bodyKey: 'whatsNew.labelScan.body',
    link: { labelKey: 'whatsNew.labelScan.link', href: '/add' },
  },
  {
    icon: PROTEIN_ICON,
    titleKey: 'whatsNew.proteinSurfaces.title',
    bodyKey: 'whatsNew.proteinSurfaces.body',
    bodyKeyFor: { ios: 'whatsNew.proteinSurfaces.bodyIos' },
    // A link, as Medication's (S25 r14 WN-1): "Settings → Protein first" as
    // plain text beside a tappable "Open Medication" was two ways to point.
    link: { labelKey: 'whatsNew.proteinSurfaces.link', labelKeyInSettings: 'whatsNew.proteinSurfaces.linkHere', href: '/settings', onWhenProteinFirst: 'whatsNew.proteinSurfaces.isOn' },
  },
];

/** The items this platform shows, each with the body written for it. Pure:
 *  the screen passes `Platform.OS`. Anything but iOS/Android (web, tests)
 *  reads as Android's, the superset. */
export function whatsNewItemsFor(
  os: string,
  items: readonly WhatsNewItem[] = WHATS_NEW_ITEMS,
): { icon: WhatsNewItem['icon']; titleKey: I18nKey; bodyKey: I18nKey; link?: WhatsNewItem['link'] }[] {
  const platform: WhatsNewPlatform = os === 'ios' ? 'ios' : 'android';
  return items
    .filter((item) => !item.only || item.only === platform)
    .map((item) => ({
      icon: item.icon,
      titleKey: item.titleKey,
      bodyKey: item.bodyKeyFor?.[platform] ?? item.bodyKey,
      ...(item.link ? { link: item.link } : {}),
    }));
}

/**
 * Should the What's New screen open by itself right now — and if not, should
 * the release be marked seen without showing it?
 *
 * Pure, so the judgement calls live in a test rather than on a device:
 *
 *  - **A fresh install reads nothing.** Everything is new to somebody who just
 *    arrived; release notes on day one are a tour, and the tour is a separate
 *    screen. "Fresh" is: nothing ever stored AND the tour not yet seen. The
 *    caller marks the current release seen (`'mark'`) so the NEXT release is
 *    the first one they read about. An existing user who simply never
 *    dismissed the old banner has toured, so they still get this one.
 *  - **Once per release**, keyed by `WHATS_NEW_VERSION` — several OTAs can
 *    ride one set of notes and none of them re-opens it.
 *  - **Never over someone mid-task**: only from the tab root, never during
 *    onboarding, the tour, or onboarding's first-log sheet.
 *
 * @param seen     the stored version; `undefined` while storage is loading,
 *                 `null` when nothing was ever stored
 * @param tourSeen the tour flag; `null` while loading
 */
export function shouldAutoOpenWhatsNew(args: {
  seen: string | null | undefined;
  profileCompleted: boolean;
  route: string | undefined;
  tourSeen: boolean | null;
  held?: boolean;
}): 'open' | 'mark' | 'none' {
  const { seen, profileCompleted, route, tourSeen, held = false } = args;
  if (seen === undefined || tourSeen === null) return 'none';
  if (seen === WHATS_NEW_VERSION) return 'none';
  if (!profileCompleted) return 'none';
  if (seen === null && !tourSeen) return 'mark';
  // No longer waits on the tour: since S25 FR-5 the tour does not open by
  // itself, so an existing user who never toured would never see a release.
  if (held) return 'none';
  return route === 'index' ? 'open' : 'none';
}
