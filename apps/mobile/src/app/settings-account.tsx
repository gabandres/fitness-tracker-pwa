import Ionicons from '@/components/Icon';
import { useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Alert, Platform, Text, TouchableOpacity, View } from 'react-native';
import { DetailScrollView } from '@/components/DetailHeader';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import {
  type ImportParseError,
  type ImportParseResult,
  type WorkoutImport,
  parseImportCsv,
  parseWorkoutCsv,
} from '@macrolog/core';
import { useAuth } from '@/lib/auth';
import { useMedicationLog } from '@/lib/medication';
import { importLogs } from '@/lib/ledger';
import { exportDataCsv } from '@/lib/dataExport';
import { openInApp } from '@/lib/open-external';
import { FEATURES, isFeatureOn } from '@/lib/features';
import { ConfirmHost, confirm } from '@/components/ConfirmSheet';
import { showToast } from '@/components/Toast';
import { OfflineBanner } from '@/components/OfflineBanner';
import { SignInMethodsCard } from '@/components/SignInMethodsCard';
import { Touchable } from '@/components/Touchable';
import { ChoiceRow, NavRow, SettingsSection, createSettingsStyles } from '@/components/settings/SettingsParts';
import { formatDate, formatNumber } from '@/lib/date-format';
import { ACCESSIBILITY_FONT_SCALE, useStacked } from '@/lib/font-scale';
import { runWorkoutImport } from '@/lib/workout-import';
import * as haptics from '@/lib/haptics';
import { type I18nKey, useLocale, useT } from '@/i18n';
import { useTheme, useThemedStyles } from '@/lib/theme-context';

/**
 * Settings → Your data & account (S25 SET-2): the file both ways (export,
 * import), how you sign in, the policies, and leaving — sign out, delete the
 * account. They were the bottom third of a ~9-screen Settings, under owner-
 * level training controls; here they are one row from Settings and the
 * store's must-shows stay within reach: privacy and account deletion are two
 * taps from Settings, three from any tab (A82/A83).
 *
 * Order: what you do with your data, then the account, then the policies, and
 * Delete account last, alone in its card in the danger colour — where every
 * platform puts it and a store reviewer looks for it. Deletion runs IN-APP
 * (Apple 5.1.1(v)).
 */

const IMPORT_ERR_KEY: Record<ImportParseError, I18nKey> = {
  'empty-file': 'settings.importErrEmpty',
  'no-header-match': 'settings.importErrHeader',
  'no-rows': 'settings.importErrRows',
};

/** Read a picked CSV's text cross-platform: fetch a blob URL on web, the
 *  expo-file-system File API on device. */
async function readCsvText(uri: string): Promise<string> {
  if (Platform.OS === 'web') {
    const res = await fetch(uri);
    return res.text();
  }
  const { File } = await import('expo-file-system');
  return new File(uri).text();
}

/** Between the two delete confirms, and before the export the first one
 *  offers: the sheet's 180 ms exit plus the modal's own dismissal, so the next
 *  sheet (or the share sheet) is not presented over one still closing. */
const DELETE_STEP_GAP_MS = 350;

export default function SettingsAccount() {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createSettingsStyles);
  const { colors } = useTheme();
  const { user, profile, signOut, deleteAccount, isAdmin } = useAuth();
  const router = useRouter();
  // Scheduled cloud export (docs/cloud-export.md): hidden until the flag is on.
  const cloudExportOn = isFeatureOn(FEATURES.cloudExport, { isAdmin });
  // Only to say, in the sign-out confirmation, that a medication log goes with it.
  const medication = useMedicationLog(user?.uid, t);
  const stacked = useStacked(ACCESSIBILITY_FONT_SCALE);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  /** The sequence lives in the auth layer (`runAccountDeletion`); only a
   *  failure that left the account intact and the user signed in lands here. */
  async function runDeleteAccount() {
    setDeleting(true);
    await deleteAccount()
      .then(() => setDeleting(false))
      .catch((e: unknown) => {
        setDeleting(false);
        Alert.alert(t('settings.deleteAccount'), t('settings.deleteFailed'));
        console.warn('deleteAccount failed', e);
      });
  }

  async function onExport() {
    if (!user || exporting) return;
    haptics.tap();
    setExporting(true);
    setExportMsg(null);
    // Promise chains rather than `try/catch/finally`: the React Compiler skips
    // the whole screen over the statement form.
    await exportDataCsv(user.uid, { travelPeriods: profile?.travelPeriods, unitSystem: profile?.unitSystem === 'metric' ? 'metric' : 'us' })
      .then(({ rows }) => {
        haptics.success();
        setExportMsg(t('settings.exportDone', { n: rows }));
      })
      .catch(() => setExportMsg(t('settings.exportError')))
      .finally(() => setExporting(false));
  }

  function confirmDeleteFinal() {
    confirm({
      title: t('settings.deleteFinalTitle'),
      body: t('settings.deleteFinalBody'),
      confirmText: t('settings.deleteFinalCta'),
      destructive: true,
      onConfirm: () => void runDeleteAccount(),
    });
  }

  /** Two-step confirm, then delete in-app (Apple 5.1.1(v)). The callable
   *  cascades Firestore + Storage + the Auth user; deleting the Auth user
   *  invalidates our token, so we sign out locally either way and let the
   *  root AuthGate return to the sign-in screen.
   *
   *  Both steps are the app's confirm sheet since S25 R3 SET-7 — they were two
   *  native alerts while Sign out, one card above, was the sheet: two looks
   *  for one kind of question. The steps, their words and the deletion are
   *  unchanged. The first step also offers the export, so nobody erases a
   *  history they meant to keep a copy of. The second step waits for the first
   *  sheet to finish closing, and its buttons sit side by side where the
   *  first's are stacked, so a hurried double tap cannot land on both. */
  function confirmDeleteAccount() {
    if (deleting) return;
    haptics.tap();
    confirm({
      title: t('settings.deleteAccount'),
      body: t('settings.deleteConfirmBody'),
      confirmText: t('settings.deleteConfirmCta'),
      destructive: true,
      // Step one only moves on (S25 R4 SET-7), outlined red; the filled red
      // is kept for "Delete forever", the step that acts. Its label is the
      // verb with an ellipsis, "Delete account…" (r6 SET-3, A32): a bare
      // "Continue" said nothing about where it went.
      outlined: true,
      secondaryText: t('settings.deleteExportFirst'),
      onSecondary: () => {
        setTimeout(() => void onExport(), DELETE_STEP_GAP_MS);
      },
      onConfirm: () => {
        setTimeout(confirmDeleteFinal, DELETE_STEP_GAP_MS);
      },
    });
  }

  const [importPreview, setImportPreview] = useState<ImportParseResult | null>(null);
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  // A Hevy / Strong workout export (UX_AUDIT S24-17): its own preview, since
  // it asks for a unit when the file does not name one and reports progress.
  const [workoutPreview, setWorkoutPreview] = useState<WorkoutImport | null>(null);
  const [workoutUnit, setWorkoutUnit] = useState<'kg' | 'lb'>('lb');
  const [workoutProgress, setWorkoutProgress] = useState<{ done: number; total: number } | null>(null);

  /** A picked file's preview: a workout export or a food diary. */
  function showImport(text: string) {
    // A workout export first: it is recognised by its exercise column, which
    // no food diary has, so the two can never be mistaken for each other.
    const workouts = parseWorkoutCsv(text);
    if (workouts) {
      setImportPreview(null);
      setWorkoutUnit(workouts.unit ?? (profile?.unitSystem === 'metric' ? 'kg' : 'lb'));
      setWorkoutPreview(workouts);
      return;
    }
    setWorkoutPreview(null);
    const parsed = parseImportCsv(text);
    if (!parsed.ok) {
      setImportMsg(t(IMPORT_ERR_KEY[parsed.error]));
      return;
    }
    setImportPreview(parsed.result);
  }

  async function pickImport() {
    haptics.tap();
    setImportMsg(null);
    const res = await DocumentPicker.getDocumentAsync({
      type: ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel', '*/*'],
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.[0]) return;
    // A promise chain, not `try/catch`: the React Compiler skips a component
    // holding a conditional inside a try block.
    await readCsvText(res.assets[0].uri)
      .then(showImport)
      .catch(() => setImportMsg(t('settings.importErrGeneric')));
  }

  async function confirmImport() {
    if (!user || !importPreview || importing) return;
    setImporting(true);
    await importLogs(user.uid, importPreview.entries)
      .then((n) => {
        setImportPreview(null);
        setImportMsg(t('settings.importDone', { n }));
      })
      .catch(() => setImportMsg(t('settings.importErrGeneric')))
      .finally(() => setImporting(false));
  }

  async function confirmWorkoutImport() {
    if (!user || !workoutPreview || importing) return;
    setImporting(true);
    setWorkoutProgress({ done: 0, total: workoutPreview.workouts.length });
    await runWorkoutImport(user.uid, workoutPreview, workoutUnit, (done, total) => setWorkoutProgress({ done, total }))
      .then((r) => {
        setWorkoutPreview(null);
        const parts = [t('settings.workoutImportDone', { n: r.imported })];
        if (r.duplicates > 0) parts.push(t('settings.workoutImportDup', { n: r.duplicates }));
        if (r.exercisesAdded > 0) parts.push(t('settings.workoutImportLifts', { n: r.exercisesAdded }));
        if (r.failed > 0) parts.push(t('settings.workoutImportFailed', { n: r.failed }));
        setImportMsg(parts.join(' '));
      })
      .catch(() => setImportMsg(t('settings.importErrGeneric')))
      .finally(() => {
        setImporting(false);
        setWorkoutProgress(null);
      });
  }

  /** Sign-out asks first (S18-6): one step, not deletion's two — this is
   *  reversible. */
  function confirmSignOut() {
    haptics.tap();
    confirm({
      title: t('settings.signOut'),
      // What stays and what goes (S25 R2 SET-7): the account keeps every
      // log; a medication log lives only on this phone and sign-out removes
      // it — said HERE, where the choice is made, whenever there is one
      // (a medicine OR a dose on record).
      // Which account, first (S25 r18 sign-out): on a shared phone the
      // question is whose data this is.
      body: [
        user?.email ? t('settings.signOutAs', { email: user.email }) : null,
        t(
          medication.log.medications.length > 0 || medication.log.doses.length > 0
            ? 'settings.signOutMedication'
            : 'settings.signOutConfirm',
        ),
      ]
        .filter(Boolean)
        .join('\n'),
      confirmText: t('settings.signOut'),
      // Ink, not red (r6 SET-3): signing out loses nothing and is undone by
      // signing in. Filled red here outranked step one of Delete account.
      onConfirm: () => {
        signOut().catch((e: unknown) => {
          // Said, not just logged: a sign-out that silently did nothing
          // leaves someone believing they are off a shared phone.
          console.warn('signOut failed', e);
          showToast(t('settings.signOutFailed'));
        });
      },
    });
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <View style={styles.bannerSlot}>
        <OfflineBanner />
      </View>
      <DetailScrollView contentContainerStyle={styles.body}>
        {/* ── Your data ── the file, both ways. The action is the whole row
            (S25): the label, what it does, and the button that does it. */}
        <SettingsSection>{t('settings.yourDataSection')}</SettingsSection>
        <View style={styles.card}>
          <View style={styles.floorStacked}>
            <View>
              <Text style={styles.rowLabel}>{t('settings.exportTitle')}</Text>
              <Text style={styles.rowValue}>{t('settings.exportSub')}</Text>
            </View>
            <Touchable
              style={[styles.secondaryBtn, exporting && styles.exportBtnDisabled]}
              onPress={onExport}
              disabled={exporting}
              accessibilityRole="button"
              accessibilityLabel={exporting ? t('settings.exportPreparing') : t('settings.exportTitle')}
              accessibilityState={{ disabled: exporting, busy: exporting }}
              testID="settings-export"
            >
              <Ionicons name="download-outline" size={18} color={colors.ink} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              <Text style={styles.secondaryBtnText}>
                {exporting ? t('settings.exportPreparing') : t('settings.exportButton')}
              </Text>
            </Touchable>
          </View>
          {exportMsg ? <Text style={styles.exportMsg} accessibilityLiveRegion="polite">{exportMsg}</Text> : null}
          {cloudExportOn ? (
            <NavRow
              label={t('cloudExport.title')}
              sub={t('cloudExport.navSub')}
              onPress={() => router.push('/settings-cloud-export')}
              testID="settings-cloud-export"
              divided
            />
          ) : null}

          <View style={styles.floorStackedDivided} testID="settings-import-row">
            <View>
              <Text style={styles.rowLabel}>{t('settings.importTitle')}</Text>
              <Text style={styles.rowValue}>{t('settings.importSub')}</Text>
            </View>
            <Touchable
              style={styles.secondaryBtn}
              onPress={pickImport}
              accessibilityRole="button"
              accessibilityLabel={t('settings.importTitle')}
              testID="settings-import"
            >
              {/* The mirror of Export's download glyph (S25 r20 DA-1): the cloud glyph
                  drew with more inner space, so the two rows' icons sat unevenly. */}
              <Ionicons name="push-outline" size={18} color={colors.ink} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              <Text style={styles.secondaryBtnText}>{t('settings.importButton')}</Text>
            </Touchable>
          </View>
          {importPreview ? (
            <View style={styles.importPreview}>
              <Text style={styles.rowLabel}>
                {t('settings.importPreview', {
                  n: importPreview.entries.length,
                  from: importPreview.firstDate ?? '?',
                  to: importPreview.lastDate ?? '?',
                })}
              </Text>
              {importPreview.skipped > 0 ? (
                <Text style={styles.rowValue}>{t('settings.importSkipped', { n: importPreview.skipped })}</Text>
              ) : null}
              <Text style={[styles.rowValue, { color: colors.accent }]}>{t('settings.importDupWarning')}</Text>
              <View style={styles.importActions}>
                <Touchable
                  style={[styles.exportBtn, importing && styles.exportBtnDisabled]}
                  onPress={confirmImport}
                  disabled={importing}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: importing, busy: importing }}
                  testID="settings-import-confirm"
                >
                  <Text style={styles.exportBtnText}>
                    {importing ? t('settings.importImporting') : t('settings.importConfirm')}
                  </Text>
                </Touchable>
                <TouchableOpacity
                  style={styles.textBtn}
                  onPress={() => setImportPreview(null)}
                  disabled={importing}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: importing }}
                  testID="settings-import-cancel"
                >
                  <Text style={styles.importCancel}>{t('settings.importCancel')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
          {workoutPreview ? (
            <View style={styles.importPreview} testID="settings-workout-import">
              <Text style={styles.rowLabel}>
                {t('settings.workoutImportPreview', {
                  n: workoutPreview.workouts.length,
                  sets: formatNumber(workoutPreview.sets, locale),
                  from: workoutPreview.firstDate ? formatDate(workoutPreview.firstDate, locale, { year: 'numeric', month: 'short', day: 'numeric' }) : '?',
                  to: workoutPreview.lastDate ? formatDate(workoutPreview.lastDate, locale, { year: 'numeric', month: 'short', day: 'numeric' }) : '?',
                })}
              </Text>
              {workoutPreview.skippedRows > 0 ? (
                <Text style={styles.rowValue}>{t('settings.workoutImportSkipped', { n: workoutPreview.skippedRows })}</Text>
              ) : null}
              {/* The file did not name its unit: ask, never assume. */}
              {workoutPreview.unit == null ? (
                <>
                  <Text style={styles.rowValue}>{t('settings.workoutImportUnitAsk')}</Text>
                  <ChoiceRow
                    label={t('settings.workoutImportUnitAsk')}
                    options={[
                      { key: 'lb', label: 'lb', testID: 'settings-workout-unit-lb' },
                      { key: 'kg', label: 'kg', testID: 'settings-workout-unit-kg' },
                    ]}
                    value={workoutUnit}
                    onPick={(k) => setWorkoutUnit(k)}
                    disabled={importing}
                    stacked={stacked}
                  />
                </>
              ) : null}
              <Text style={styles.rowValue}>{t('settings.workoutImportNote')}</Text>
              <View style={styles.importActions}>
                <Touchable
                  style={[styles.exportBtn, importing && styles.exportBtnDisabled]}
                  onPress={confirmWorkoutImport}
                  disabled={importing}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: importing, busy: importing }}
                  testID="settings-workout-import-confirm"
                >
                  <Text style={styles.exportBtnText}>
                    {importing && workoutProgress
                      ? t('settings.workoutImportProgress', { done: workoutProgress.done, total: workoutProgress.total })
                      : t('settings.importConfirm')}
                  </Text>
                </Touchable>
                <TouchableOpacity
                  style={styles.textBtn}
                  onPress={() => setWorkoutPreview(null)}
                  disabled={importing}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: importing }}
                  testID="settings-workout-import-cancel"
                >
                  <Text style={styles.importCancel}>{t('settings.importCancel')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
          {importMsg ? <Text style={styles.exportMsg} accessibilityLiveRegion="polite">{importMsg}</Text> : null}
        </View>

        {/* ── Sign-in methods ── its own heading, from the card. */}
        <SignInMethodsCard />

        {/* ── About & legal ── Apple 5.1.1(i) requires the privacy policy to
            be reachable inside the app, and 1.4.1 wants a medical disclaimer on
            a health app. The Open Food Facts credit satisfies ODbL attribution
            (5.2.2). Opened in the in-app browser (S25 SET-10), so reading a
            policy does not leave Ignia for Safari. */}
        <SettingsSection>{t('settings.aboutLegalSection')}</SettingsSection>
        <View style={styles.card}>
          <NavRow
            external
            label={t('settings.privacyPolicy')}
            onPress={() => void openInApp('https://ignia.fit/privacy', t)}
            testID="settings-privacy"
          />
          <NavRow
            external
            divided
            label={t('settings.termsOfUse')}
            onPress={() => void openInApp('https://ignia.fit/terms', t)}
            testID="settings-terms"
          />
          <Text style={styles.legalBody}>{t('settings.medicalDisclaimer')}</Text>
          <Text style={styles.legalNote}>{t('settings.dataCredit')}</Text>
        </View>

        {/* ── Account ── who you are signed in as, Sign out and Delete
            account, in ONE card at the very bottom (S25 r8 Visual): the two
            ways to leave sat a whole legal card apart. Delete is the last
            control, divided off and in the danger colour. */}
        <SettingsSection>{t('settings.account')}</SettingsSection>
        <View style={styles.card}>
          {/* Email on its own line, single-line + middle-ellipsis — a long
              address wrapped mid-word before. */}
          <View style={styles.accountHead}>
            <Text style={styles.rowLabel}>{t('settings.signedInAs')}</Text>
            <Text style={styles.accountEmail} numberOfLines={1} ellipsizeMode="middle">
              {user?.email ?? '—'}
            </Text>
          </View>
          {/* The page's one button size (r6 SET-9): an outlined button as
              Export, Import and Connect are — it was bare text. */}
          <Touchable
            style={[styles.secondaryBtn, styles.selfStart]}
            onPress={confirmSignOut}
            accessibilityRole="button"
            accessibilityLabel={t('settings.signOut')}
            testID="settings-signout"
          >
            <Ionicons name="log-out-outline" size={18} color={colors.ink} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
            <Text style={styles.secondaryBtnText}>{t('settings.signOut')}</Text>
          </Touchable>
          <Touchable
            style={[styles.deleteRow, styles.deleteRowDivided]}
            onPress={confirmDeleteAccount}
            disabled={deleting}
            accessibilityRole="button"
            accessibilityState={{ disabled: deleting, busy: deleting }}
            testID="settings-delete-account"
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.deleteLabel}>{t('settings.deleteAccount')}</Text>
              <Text style={styles.rowValue}>
                {deleting ? t('settings.deleteAccountBusy') : t('settings.deleteAccountSub')}
              </Text>
            </View>
            {deleting ? (
              <ActivityIndicator color={colors.danger} />
            ) : (
              <Ionicons name="trash-outline" size={16} color={colors.danger} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
            )}
          </Touchable>
        </View>
      </DetailScrollView>
      {/* A root-stack screen over the tabs: Sign out's and Sign-in methods'
          confirms are drawn by this host (as on Settings). */}
      <ConfirmHost />
    </SafeAreaView>
  );
}
