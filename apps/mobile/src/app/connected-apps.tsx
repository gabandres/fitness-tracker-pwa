import Ionicons from '@/components/Icon';
import * as Application from 'expo-application';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, { FadeInUp, FadeOut, ReduceMotion } from 'react-native-reanimated';
import { BottomSheet } from '@/components/BottomSheet';
import { ConfirmHost, confirm } from '@/components/ConfirmSheet';
import { ConnectRow } from '@/components/ConnectRow';
import { DetailScrollView, HeaderBack } from '@/components/DetailHeader';
import { useAuth } from '@/lib/auth';
import { useLocale, useT } from '@/i18n';
import { announce } from '@/lib/a11y';
import { formatNumber } from '@/lib/date-format';
import { syncWhen } from '@/components/body/HealthFooter';
import { openHealthPermissions, useHealthSync } from '@/lib/health-sync';
import { useOura } from '@/lib/oura';
import * as haptics from '@/lib/haptics';
import { captureError } from '@/lib/sentry';
import { isExpectedHealthState } from '@/lib/health-errors';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { contentColumn, font, radius, space, TARGET } from '@/theme';
import { Touchable } from '@/components/Touchable';
import { bumpConnectedSummary } from '@/lib/connected-summary';

/**
 * `READ_EXERCISE` first shipped in an Android manifest at vc 38
 * (`patch-android-release.mjs` step 4b), so the "cardio import arrives with
 * the next update" line is true only on older binaries. It was unconditional
 * until 2026-09-03 and read as stale on vc 42, the first binary a Health
 * Connect grant actually succeeded on. Unknown build → assume old.
 */
const ANDROID_CARDIO_IN_BINARY = Number(Application.nativeBuildVersion ?? 0) >= 38;
/** HealthKit background delivery needs the entitlement the plugin's
 *  `background: true` adds — iOS build 75 (1.2.11) on (2026-11-06). */
const IOS_STEPS_BACKGROUND_IN_BINARY = Number(Application.nativeBuildVersion ?? 0) >= 75;

/** "Oura connected" in and out — module constants, so a render of this screen
 *  does not build two new Reanimated builders for an unchanged config. */
const SUCCESS_ENTER = FadeInUp.duration(320).reduceMotion(ReduceMotion.System);
const SUCCESS_EXIT = FadeOut.duration(220).reduceMotion(ReduceMotion.System);

/**
 * Connected apps — third-party services that import into Ignia.
 *
 * ## Why this is a screen and not a Settings section
 *
 * It was a section, and the owner's verdict on it was that connecting to a
 * third party "should be way better UX". He was right, and the concrete
 * failure underneath the aesthetic one is worth naming: **the app never told
 * anyone the connection had worked.** Consent completes in a system browser,
 * the user comes back, and one line of text changed. No success moment, no
 * count, no last-synced — nothing to distinguish "linked and importing" from
 * "linked and silently broken".
 *
 * So this screen is built around evidence rather than copy: a status pill, when
 * the ring was last read, and how much came back. Those three answer "is it
 * working?" without the user having to go and check Train.
 *
 * ## Apple Health belongs here too, and the first version was wrong to split it
 *
 * It was left in Settings on the reasoning that it is an OS permission rather
 * than an OAuth account — no credential, no revocation page, no scopes. That
 * is a true distinction and the wrong one to organise a screen around: it
 * describes how the integration is *implemented*, not what it *is* to the
 * person using it. Someone asking "what is feeding my app?" means Apple Health
 * every bit as much as Oura, and answering that in two different places is how
 * the Settings page grew two near-identical sections in the first place.
 *
 * So both live here, and both get the same evidence: is it on, when did it last
 * run, what came back. The platform branches Health needs are a few lines, and
 * "the code is fiddlier" was never a reason to make the user look in two
 * places.
 *
 * ## Adding the second provider
 *
 * Keep the card shape and lift it into `src/components/` at that point, not
 * before — `src/app/` holds routes and nothing else (AGENTS.md), so a shared
 * card cannot live in this file once two screens want it. One provider does not
 * need the abstraction; two do.
 */
/** A connect that ends in an expected OS state — HealthKit Code=5 "not
 *  determined" when the user leaves the app with the permission sheet up
 *  (IGNIA-MOBILE-19, 1.2.11), Code=6 locked — is already answered on screen
 *  by the denied copy; it is not a defect, so it is not sent to Sentry. */
function reportHealthFailure(e: unknown, where: string) {
  if (!isExpectedHealthState(e)) captureError(e, { where });
}

/**
 * "What Ignia reads" — one tap away on every provider's card (S25 R3 SET-6).
 * What a health integration reads is exactly what a user is entitled to check;
 * collapsed, because open it was most of what made a card feel heavy.
 * `testID` names the panel; its toggle is `${testID}-toggle`.
 */
function ReadsDisclosure({
  open,
  onToggle,
  lines,
  testID,
}: {
  open: boolean;
  onToggle: () => void;
  lines: string[];
  testID: string;
}) {
  const t = useT();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <>
      <TouchableOpacity
        onPress={onToggle}
        style={styles.disclosure}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        testID={`${testID}-toggle`}
      >
        <Text style={styles.disclosureText}>{t('connected.details')}</Text>
        <Ionicons
          name={open ? 'chevron-up' : 'chevron-down'}
          size={18}
          color={colors.muted}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      </TouchableOpacity>
      {open ? (
        <View style={styles.details} testID={testID}>
          {lines.map((line) => (
            <Text key={line} style={styles.detailText}>{line}</Text>
          ))}
        </View>
      ) : null}
    </>
  );
}

export default function ConnectedAppsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const t = useT();
  const locale = useLocale();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const oura = useOura(user?.uid);
  // Settings' row re-reads what is connected once this screen closes.
  useEffect(() => () => bumpConnectedSummary(), []);
  const healthSync = useHealthSync(user?.uid);
  const [showDetails, setShowDetails] = useState(false);
  const [showHealthDetails, setShowHealthDetails] = useState(false);
  const [healthMsg, setHealthMsg] = useState<string | null>(null);
  /** The last Health answer was "denied" — the one outcome with a next step
   *  this screen can offer: the OS permission screen (Body review, U11). */
  const [healthDenied, setHealthDenied] = useState(false);
  const store = Platform.OS === 'ios' ? t('health.storeIos') : t('health.storeAndroid');
  // What each store is asked for (`requestPermissions`): Health Connect is never
  // asked for steps, distance or heart rate, and HealthKit never for writing
  // workouts. The sheet before the prompt and "What Ignia reads" show the same.
  const healthLines = [
    t(Platform.OS === 'ios' ? 'connected.healthPrime.reads' : 'connected.healthPrime.readsAndroid'),
    t(Platform.OS === 'ios' ? 'connected.healthPrime.writes' : 'connected.healthPrime.writesAndroid'),
    t('connected.healthPrime.privacy'),
  ];
  const deniedMsg = Platform.OS === 'ios' ? t('settings.healthDeniedIos') : t('settings.healthDeniedAndroid');

  /** Results are SPOKEN (A9): a status line that changes under a button the
   *  user just pressed is invisible to VoiceOver otherwise. Android reads the
   *  line through its live region. */
  useEffect(() => {
    if (healthMsg) announce(healthMsg, { androidHasLiveRegion: true });
  }, [healthMsg]);
  /** The rationale sheet that precedes the OS health prompt (S18 "priming"):
   *  what is read, what is written, where it goes. Open only on a fresh
   *  connect — a reconnect for wider scopes already had the explanation. */
  const [healthPrimeOpen, setHealthPrimeOpen] = useState(false);

  /** The health calls do not catch (`health-sync.ts`); a rejection from the
   *  OS bridge used to leave the control flipped with nothing said and reach
   *  Sentry unhandled. The denied copy is the honest fallback: whatever the
   *  cause, Health is not connected. */
  async function connectHealthNow() {
    // `.then/.catch` rather than `try/catch` in these handlers: a conditional
    // inside a try statement makes the React Compiler skip the whole screen.
    await healthSync
      .connect()
      .then((ok) => {
        setHealthDenied(!ok);
        setHealthMsg(ok ? t('settings.healthConnected') : deniedMsg);
      })
      .catch((e: unknown) => {
        setHealthDenied(true);
        setHealthMsg(deniedMsg);
        reportHealthFailure(e, 'connectedApps.toggleHealth');
      });
  }

  async function toggleHealth(next: boolean) {
    haptics.tap();
    if (next) {
      // Explain first, ask second. The row stays "Not connected" until the
      // OS says yes — its state is `healthSync.connected`, not this tap.
      setHealthPrimeOpen(true);
      return;
    }
    try {
      await healthSync.disconnect();
      setHealthMsg(null);
      setHealthDenied(false);
    } catch (e) {
      setHealthMsg(deniedMsg);
      captureError(e, { where: 'connectedApps.toggleHealth' });
    }
  }

  /** Re-prompt for the OS health scopes. Connecting again IS the whole fix —
   *  `connectHealth` stamps the current scope version only on success, so a
   *  declined prompt leaves the banner up rather than silently clearing it. */
  async function onHealthReconnect() {
    haptics.tap();
    await healthSync
      .connect()
      .then((ok) => {
        setHealthDenied(!ok);
        setHealthMsg(ok ? t('settings.healthConnected') : deniedMsg);
      })
      .catch((e: unknown) => {
        setHealthDenied(true);
        setHealthMsg(deniedMsg);
        reportHealthFailure(e, 'connectedApps.reconnect');
      });
  }

  async function onHealthSyncNow() {
    haptics.tap();
    try {
      const n = await healthSync.syncNow();
      setHealthMsg(t('settings.healthSynced', { n: formatNumber(n, locale) }));
    } catch (e) {
      // Bug 10: this was a haptic and nothing else — a failed sync looked
      // exactly like a sync that found nothing new.
      haptics.warning();
      setHealthMsg(t('health.syncFailed', { store }));
      captureError(e, { where: 'connectedApps.syncNow' });
    }
  }

  const connected = oura.status.connected;

  /** Disconnecting deletes our copy of the grant, and coming back means the
   *  whole Oura sign-in again — so it asks first, and says so (re-score). */
  function confirmOuraDisconnect() {
    haptics.tap();
    confirm({
      title: t('oura.disconnectTitle'),
      body: t('oura.disconnectBody'),
      confirmText: t('oura.disconnect'),
      destructive: true,
      onConfirm: () => void oura.disconnect(),
    });
  }

  /**
   * The success moment.
   *
   * Consent finishes in a system browser, so the app has no callback to react
   * to — the only signal is the status document flipping to `connected`. That
   * transition is what this watches, which is also why it is honest: it fires
   * when the link genuinely exists, not when the browser merely closed. A user
   * who tapped Cancel at Oura sees nothing, because nothing happened.
   *
   * It auto-clears: a success banner that stays forever stops meaning "just
   * now" and becomes furniture.
   */
  // `null` until the FIRST ready value: `useOuraStatus` starts at
  // `connected: false` before the snapshot lands, so seeding from that made an
  // already-linked user's first snapshot look like a fresh link — the success
  // banner and haptic fired on every visit to this screen.
  const wasConnected = useRef<boolean | null>(null);
  const [justConnected, setJustConnected] = useState(false);

  // The banner's entrance is Reanimated with `ReduceMotion.System` (A12 / bug
  // 11): it was an RN `Animated` back-ease that overshot to 1.0x scale for
  // everyone, Reduce Motion or not. Now a reduce-motion user gets a plain
  // appear/disappear; the 2.6 s life is a timer rather than an animation
  // sequence, so it holds either way.
  useEffect(() => {
    if (!oura.ready) return;
    if (wasConnected.current === false && connected) {
      setJustConnected(true);
      haptics.success();
      announce(t('connected.justConnected'));
    }
    wasConnected.current = connected;
  }, [connected, oura.ready, t]);
  useEffect(() => {
    if (!justConnected) return;
    const timer = setTimeout(() => setJustConnected(false), 2600);
    return () => clearTimeout(timer);
  }, [justConnected]);

  // Oura's outcome lines, spoken once per result (A9).
  useEffect(() => {
    if (oura.failed) announce(t('oura.failed'));
  }, [oura.failed, t]);
  useEffect(() => {
    if (oura.linkMessage) announce(t(oura.linkMessage));
  }, [oura.linkMessage, t]);
  useEffect(() => {
    const r = oura.result;
    if (!r) return;
    announce(!r.linked ? t('oura.needsReconnect') : r.written > 0 ? t('oura.synced', { n: r.written }) : t('oura.syncedNone'));
  }, [oura.result, t]);

  /** The native header's back button exists only when there is somewhere to
   *  go back TO. A cold deep link has nothing beneath it, so there the header
   *  gets a chevron to Settings instead — the one escape this screen needs. */
  const r = router as typeof router & { canGoBack?: () => boolean };
  const orphan = typeof r.canGoBack === 'function' && !r.canGoBack();

  const healthLast = healthSync.lastSync ?? null;
  // One formatter with Body's footer: the time alone today, day + time before.
  const healthWhen = healthLast ? syncWhen(new Date(healthLast.atMs), locale) : null;
  const syncedAt = oura.status.lastSyncedAt;
  const records = oura.status.lastRecordCount;

  return (
    <View style={styles.screen}>
      {/* The native stack header (re-score 3, Platform): the system back
          button with its swipe, its long-press history and the iOS 26 glass.
          Its look and title are the shared detail header in the root layout
          since S21-9 — this had a large title of its own, the one pushed
          screen whose header differed from the rest. Only the cold-open
          escape is this screen's own: it goes to Settings, not Today. */}
      {/* Only when orphaned: an explicit `headerLeft: undefined` would wipe
          the root layout's Android back button (S25 AND-15). */}
      <Stack.Screen
        options={
          orphan
            ? {
                // The shared back button (S25 R2 SHELL-1), to Settings.
                headerLeft: () => <HeaderBack testID="connected-apps-back" onPress={() => router.replace('/settings')} />,
              }
            : {}
        }
      />

      <DetailScrollView
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
      >
        <Text style={styles.subtitle}>{t('connected.intro', { store })}</Text>

        {/* Health leads (re-score): it is where weigh-ins come from, and
            Body's footer sends people here to find it. */}
        {healthSync.available ? (
          <View style={styles.card} testID="provider-health">
            {/* The provider's NAME, its status and one button — the same row
                as Oura's and the sign-in methods' (S25 R2 SET-4). It was a
                Switch: three patterns for one act, two on this screen. */}
            {/* Outlined (r6 SET-6): two equally heavy black Connect
                buttons competed, and neither is the page's one primary
                action — the reader picks either, or neither. */}
            <ConnectRow
              large
              secondary
              name={store}
              connected={healthSync.connected}
              onPress={() => void toggleHealth(!healthSync.connected)}
              description={t(Platform.OS === 'ios' ? 'settings.healthSub' : 'settings.healthSubAndroid')}
              testID="health-row"
              actionTestID="health-toggle"
            />

            {healthSync.connected ? (
              <>
                {/*
                  Workout import state is STATED rather than inferred, because
                  an unauthorized read returns an EMPTY LIST on both platforms —
                  so "no permission" and "no workouts" are identical to the code
                  and must not be identical here.
                */}
                <View style={styles.evidence} testID="health-evidence">
                  {/* Bug 14: the evidence this card's header promised. */}
                  <Text style={styles.evidenceLine}>
                    {healthWhen ? t('health.lastSync', { when: healthWhen }) : t('health.lastSyncNever')}
                  </Text>
                  {healthLast ? (
                    <Text style={styles.evidenceLine}>
                      {healthLast.count > 0
                        ? t('health.lastCount', { n: formatNumber(healthLast.count, locale) })
                        : t('health.lastCountNone')}
                    </Text>
                  ) : null}
                  <Text style={styles.evidenceLine}>
                    {healthSync.needsReauth
                      ? t('health.reconnectBody')
                      : Platform.OS === 'android' && !ANDROID_CARDIO_IN_BINARY
                        ? t('health.androidPending')
                        : t('health.workoutsOn')}
                  </Text>
                  {!healthSync.needsReauth && Platform.OS === 'ios' ? (
                    <Text style={styles.evidenceLine}>{t('health.ouraHint')}</Text>
                  ) : null}
                  {/* Steps (2026-11-06). iOS never says whether a READ was
                      granted, so this states what is asked for and how it
                      arrives; the reconnect line above covers a scope that
                      moved (distance, scope 4). */}
                  {Platform.OS === 'ios' ? (
                    <>
                      <Text style={styles.evidenceLine} testID="health-steps-on">{t('health.stepsOn')}</Text>
                      <Text style={styles.evidenceLine} testID="health-steps-background">
                        {IOS_STEPS_BACKGROUND_IN_BINARY ? t('health.stepsBackground') : t('health.stepsBackgroundPending')}
                      </Text>
                    </>
                  ) : null}
                </View>

                <View style={styles.actions}>
                  <Touchable
                    onPress={healthSync.needsReauth ? onHealthReconnect : onHealthSyncNow}
                    disabled={healthSync.syncing}
                    style={[styles.btn, styles.btnPrimary, healthSync.syncing && styles.btnDisabled]}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: healthSync.syncing, busy: healthSync.syncing }}
                    testID="health-sync-now"
                  >
                    <Text style={[styles.btnText, styles.btnTextPrimary]}>
                      {healthSync.syncing
                        ? t('connected.syncing')
                        : healthSync.needsReauth
                          ? t('health.reconnect')
                          : t('settings.healthSyncNow')}
                    </Text>
                  </Touchable>
                </View>
              </>
            ) : null}

            {healthMsg ? (
              <Text style={styles.msg} accessibilityLiveRegion="polite" testID="health-msg">
                {healthMsg}
              </Text>
            ) : null}
            {/* Neither OS re-shows a declined permission prompt, so "denied"
                with no way forward was a dead end (U11). */}
            {/* The same "What Ignia reads" as Oura's card (S25 R3 SET-6):
                one card had it and the other put a parenthesis in its
                description. The lines are the priming sheet's own. */}
            <ReadsDisclosure
              open={showHealthDetails}
              onToggle={() => setShowHealthDetails((v) => !v)}
              testID="health-details"
              lines={healthLines}
            />
            {healthDenied ? (
              <Touchable
                onPress={() => {
                  haptics.tap();
                  void openHealthPermissions();
                }}
                style={[styles.btn, styles.btnQuiet, styles.btnSolo]}
                accessibilityRole="button"
                testID="health-open-settings"
              >
                <Text style={[styles.btnText, styles.btnTextQuiet]}>
                  {Platform.OS === 'ios' ? t('health.openSettingsIos') : t('health.openSettingsAndroid')}
                </Text>
              </Touchable>
            ) : null}
          </View>
        ) : null}

        {justConnected ? (
          <Animated.View
            entering={SUCCESS_ENTER}
            exiting={SUCCESS_EXIT}
            style={styles.success}
            accessibilityRole="alert"
            testID="oura-just-connected"
          >
            <Ionicons name="checkmark-circle" size={22} color={colors.tealSolid} />
            <Text style={styles.successText}>{t('connected.justConnected')}</Text>
          </Animated.View>
        ) : null}

        <View style={styles.card} testID="provider-oura">
          {/* The shared connect row (S25 R2 SET-4): the status pill and the
              full-width Connect under it became the one status line and the
              one button every connectable thing has. The lock is shared, the
              words are not (bug 9 / C1): only a RUNNING connect or disconnect
              says so on this button. */}
          <ConnectRow
            large
            secondary
            name={t('oura.title')}
            connected={connected}
            onPress={connected ? confirmOuraDisconnect : oura.connect}
            description={connected ? t('oura.subConnected') : t('oura.subDisconnected')}
            busy={oura.action === 'connect' || oura.action === 'disconnect'}
            busyLabel={oura.action === 'connect' ? t('oura.connecting') : t('connected.disconnecting')}
            disabled={oura.busy || !oura.ready}
            testID="oura-row"
            actionTestID="oura-toggle"
          />

          {/*
            The evidence row — the whole reason this screen exists. A connected
            integration that has never been read looks identical to a broken one
            without it, and "Not synced yet" is a truthful, actionable state
            rather than a blank.
          */}
          {connected ? (
            <View style={styles.evidence} testID="oura-evidence">
              <Text style={styles.evidenceLine}>
                {syncedAt
                  ? t('connected.lastSynced', { when: syncWhen(syncedAt, locale) })
                  : t('connected.lastSyncedNever')}
              </Text>
              <Text style={styles.evidenceLine}>
                {records == null
                  ? t('connected.recordsUnknown')
                  : records > 0
                    ? t('connected.records', { n: records })
                    : t('connected.recordsNone')}
              </Text>
            </View>
          ) : null}

          {/*
            Scope upgrade — and as of 2026-08-24 this is LIVE, not theoretical.
            `daily` was added to the required set, and Oura cannot widen a grant
            without fresh consent, so everyone who linked before that date holds
            `workout` alone. Without this sentence they would see an empty sleep
            row and no reason for it.
          */}
          {oura.needsScopeUpgrade ? (
            <View style={styles.notice} testID="oura-scope-upgrade">
              <Text style={styles.noticeText}>{t('connected.scopeUpgrade')}</Text>
            </View>
          ) : null}

          {connected ? (
            <View style={styles.actions}>
              <Touchable
                onPress={oura.syncNow}
                disabled={oura.busy}
                style={[styles.btn, styles.btnPrimary, oura.busy && styles.btnDisabled]}
                accessibilityRole="button"
                accessibilityState={{ disabled: oura.busy, busy: oura.action === 'sync' }}
                testID="oura-sync-now"
              >
                <Text style={[styles.btnText, styles.btnTextPrimary]}>
                  {oura.action === 'sync' ? t('connected.syncing') : t('oura.syncNow')}
                </Text>
              </Touchable>
            </View>
          ) : null}

          {/*
            Four outcomes, four sentences. A single "sync failed" would tell a
            user to retry a revoked grant forever, and would report OUR parser
            being wrong about the wire shape as their ring being quiet.
          */}
          {oura.failed ? <Text style={styles.msg}>{t('oura.failed')}</Text> : null}
          {oura.linkMessage ? (
            <Text style={styles.msg} testID="oura-link-message">{t(oura.linkMessage)}</Text>
          ) : null}
          {oura.result && !oura.result.linked ? (
            <Text style={styles.msg}>{t('oura.needsReconnect')}</Text>
          ) : null}
          {oura.result?.linked ? (
            <Text style={styles.msg}>
              {oura.result.written > 0
                ? t('oura.synced', { n: oura.result.written })
                : t('oura.syncedNone')}
            </Text>
          ) : null}
          {oura.result && oura.result.skipped > 0 ? (
            <Text style={styles.msg}>{t('oura.skipped', { n: oura.result.skipped })}</Text>
          ) : null}
          {/* Declined-as-not-cardio is a DIFFERENT sentence from "no workouts",
              and #102 is what happens without it: this ring was fetching two
              real records on every sync, both `strengthTraining`, both
              correctly filtered — and the screen said the same thing it says
              for a ring that recorded nothing. The user has no way to tell a
              working integration from a broken one.

              Not phrased as a failure, because it is not one. Importing a
              strength session as cardio would duplicate what the user logs in
              Train by hand. */}
          {oura.result && oura.result.declined > 0 ? (
            <Text style={styles.msg}>{t('oura.declined', { n: oura.result.declined })}</Text>
          ) : null}
          {oura.result?.truncated ? <Text style={styles.msg}>{t('oura.truncated')}</Text> : null}
          {oura.daily && oura.daily.days > 0 ? (
            <Text style={styles.msg}>{t('oura.dailySynced', { n: oura.daily.days })}</Text>
          ) : null}
          {oura.daily?.scopeDenied ? <Text style={styles.msg}>{t('oura.dailyDenied')}</Text> : null}

          {/*
            The three explanatory paragraphs used to sit open on the card, which
            is most of what made it feel heavy. They are still one tap away,
            because what a health integration reads is exactly the thing a user
            is entitled to check — collapsing it is a layout decision, not a
            reason to bury it.
          */}
          <ReadsDisclosure
            open={showDetails}
            onToggle={() => setShowDetails((v) => !v)}
            testID="oura-details"
            lines={[t('oura.scopeNote'), t('oura.energyNote'), t('oura.revokeNote')]}
          />
        </View>
        {/* No footer that repeats the intro (S25 r5 SET-5). What sits at the
            bottom instead (S25 r8 Visual) is what the intro does not say: what
            happens to the data, and that leaving is one tap here. It follows
            the cards (S25 r20 CON-1): pinned to the foot by a spacer, it left
            a 40% empty band between the Oura card and itself. */}
        <View style={styles.privacy} testID="connected-privacy">
          <Ionicons name="lock-closed-outline" size={18} color={colors.muted} accessibilityElementsHidden importantForAccessibility="no" />
          <View style={styles.privacyText}>
            <Text style={styles.privacyTitle} accessibilityRole="header">{t('connected.privacyTitle')}</Text>
            <Text style={styles.evidenceLine}>{t('connected.privacyBody')}</Text>
          </View>
        </View>
      </DetailScrollView>

      {/* Same idiom as the rest-timer priming on Train (`RestNotifyPrompt`)
          and `ConfirmSheet`: the app explains in its own voice, then the OS
          asks. Not now leaves Health not connected and nothing recorded — a
          user who wants to read the details first can tap Connect again. */}
      <BottomSheet
        visible={healthPrimeOpen}
        onClose={() => setHealthPrimeOpen(false)}
        backdropTestID="health-prime-backdrop"
        // P1: a real iOS sheet, sized to its text. Nothing typed, so not guarded.
        native
        detents="fit"
      >
        <View style={styles.primeWrap} testID="health-prime">
          <Text style={styles.primeTitle} accessibilityRole="header">
            {t('connected.healthPrime.title')}
          </Text>
          <Text style={styles.primeBody}>{t('connected.healthPrime.body')}</Text>
          <View style={styles.primeList}>
            {healthLines.map((line) => (
              <Text key={line} style={styles.primeLine}>{line}</Text>
            ))}
          </View>
          <View style={styles.primeRow}>
            <Touchable
              style={[styles.btn, styles.btnQuiet, styles.primeBtn]}
              onPress={() => setHealthPrimeOpen(false)}
              accessibilityRole="button"
              testID="health-prime-not-now"
            >
              <Text style={[styles.btnText, styles.btnTextQuiet]}>{t('connected.healthPrime.notNow')}</Text>
            </Touchable>
            <Touchable
              style={[styles.btn, styles.btnPrimary, styles.primeBtn]}
              onPress={() => {
                haptics.tap();
                setHealthPrimeOpen(false);
                void connectHealthNow();
              }}
              accessibilityRole="button"
              testID="health-prime-continue"
            >
              <Text style={[styles.btnText, styles.btnTextPrimary]}>{t('connected.healthPrime.continue')}</Text>
            </Touchable>
          </View>
        </View>
      </BottomSheet>
      {/* A root-stack screen over the tabs: the tab layout's confirm host is
          underneath it, so confirms raised here are drawn by this one (the
          same arrangement as `scan.tsx`). */}
      <ConfirmHost />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.paper },
    body: { ...contentColumn, flexGrow: 1, paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xl, gap: space.lg },
    privacy: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: space.sm,
      paddingTop: space.md,
      borderTopWidth: 1,
      borderTopColor: colors.line,
    },
    privacyText: { flex: 1, gap: 2 },
    privacyTitle: { fontSize: font.small, color: colors.ink, fontWeight: '600' },
    subtitle: { fontSize: font.body, color: colors.muted },

    card: {
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      padding: space.lg,
      gap: space.md,
    },
    evidence: {
      gap: 2,
      paddingTop: space.sm,
      borderTopWidth: 1,
      borderTopColor: colors.line,
    },
    evidenceLine: { fontSize: font.small, color: colors.muted },

    notice: {
      backgroundColor: colors.inputBg,
      borderRadius: radius.md,
      padding: space.md,
    },
    noticeText: { fontSize: font.small, color: colors.ink },

    actions: { flexDirection: 'row', gap: space.sm },
    // 44 pt floor on every card button (A7); they were ~33.
    btn: {
      flex: 1,
      borderRadius: radius.md,
      paddingVertical: space.sm,
      paddingHorizontal: space.md,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: TARGET,
    },
    btnSolo: { flex: 0, alignSelf: 'stretch' },
    btnPrimary: { backgroundColor: colors.ink },
    btnQuiet: { borderWidth: 1, borderColor: colors.lineStrong },
    btnDisabled: { opacity: 0.5 },
    btnText: { fontSize: font.body, fontWeight: '700' },
    btnTextPrimary: { color: colors.onInk },
    btnTextQuiet: { color: colors.ink },

    msg: { fontSize: font.small, color: colors.muted },

    success: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      backgroundColor: colors.tealSoft,
      borderRadius: radius.md,
      paddingVertical: space.md,
      paddingHorizontal: space.lg,
    },
    successText: { flex: 1, fontSize: font.body, fontWeight: '700', color: colors.tealSolid },

    disclosure: {
      minHeight: TARGET,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: space.sm,
      borderTopWidth: 1,
      borderTopColor: colors.line,
    },
    disclosureText: { fontSize: font.small, fontWeight: '700', color: colors.muted },
    details: { gap: space.sm },
    detailText: { fontSize: font.small, color: colors.muted, lineHeight: font.small * 1.5 },

    // `muted`, not `faint`: faint is 2.40:1 on light paper (S18-2) and these
    // are sentences, not decoration.

    primeWrap: { gap: space.sm, paddingTop: space.xs },
    primeTitle: { fontSize: font.h3, fontWeight: '800', color: colors.ink },
    primeBody: { fontSize: font.small, color: colors.muted, lineHeight: 20 },
    primeList: { gap: space.xs, paddingVertical: space.xs },
    primeLine: { fontSize: font.small, color: colors.ink, lineHeight: 20 },
    primeRow: { flexDirection: 'row', gap: space.md, marginTop: space.md },
    /** Every card button has the 44-pt floor now; the sheet's two get more
     *  padding as well, because they are the real decision. */
    primeBtn: { minHeight: TARGET, justifyContent: 'center', paddingVertical: space.md },
  });
