import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Ionicons from '@/components/Icon';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  CLOUD_EXPORT_KEEP_MAX,
  CLOUD_EXPORT_KEEP_MIN,
  type CloudExportErrorCode,
  currentFailure,
  isValidLocalTime,
  normalizeFolderPath,
  type CloudExportProviderId,
  type CloudExportScopeMode,
  type CloudExportSettings,
} from '@macrolog/core';
import { ConfirmHost, confirm } from '@/components/ConfirmSheet';
import { DetailScrollView } from '@/components/DetailHeader';
import { useDoneKeyProps } from '@/components/KeyboardBar';
import { NativeDateField } from '@/components/NativeDatePicker';
import { OfflineBanner } from '@/components/OfflineBanner';
import { Touchable } from '@/components/Touchable';
import { ChoiceRow, SettingsSection, SwitchRow, createSettingsStyles } from '@/components/settings/SettingsParts';
import { type I18nKey, useLocale, useT } from '@/i18n';
import { plural } from '@/i18n/grammar';
import { useAuth } from '@/lib/auth';
import {
  connectProvider,
  DROPBOX_APP_FOLDER,
  disconnectCloudExport,
  runCloudExportNow,
  useCloudExport,
  type ConnectOutcome,
} from '@/lib/cloud-export';
import { nextExport, timeFromDate, timeWindow, wallClockDate } from '@/lib/cloud-export-schedule';
import { formatDate, formatTime } from '@/lib/date-format';
import { FEATURES, isFeatureOn } from '@/lib/features';
import { ACCESSIBILITY_FONT_SCALE, HEADING_INSET, headingMaxScale, useStacked } from '@/lib/font-scale';
import * as haptics from '@/lib/haptics';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';

/**
 * Settings → Your data & account → Scheduled cloud export.
 *
 * The schedule is stored here; the export runs on the server's hourly tick
 * (`docs/cloud-export.md`). Behind `FEATURES.cloudExport` — the row that opens
 * this screen is hidden while it is false, and the screen itself renders
 * nothing then, so a deep link cannot reach a half-switched-on feature.
 */

/** Messages for the codes a run or a call can end with. */
const ERROR_KEY: Record<string, I18nKey> = {
  disconnected: 'cloudExport.err.disconnected',
  forbidden: 'cloudExport.err.forbidden',
  'quota-exceeded': 'cloudExport.err.quota',
  'folder-invalid': 'cloudExport.err.folder',
  busy: 'cloudExport.err.busy',
  cooldown: 'cloudExport.err.cooldown',
  'not-connected': 'cloudExport.err.notConnected',
};
const errorKey = (code: string): I18nKey => ERROR_KEY[code] ?? 'cloudExport.err.generic';

/** What to do about a failure that keeps coming back, for the banner: the
 *  known reason and its remedy, not "check everything" (UX r7 U-ERR-1-1). */
const REMEDY_KEY: Partial<Record<CloudExportErrorCode, I18nKey>> = {
  forbidden: 'cloudExport.fix.forbidden',
  'quota-exceeded': 'cloudExport.fix.quota',
  'folder-invalid': 'cloudExport.fix.folder',
};
const remedyKey = (code: CloudExportErrorCode | null): I18nKey => (code && REMEDY_KEY[code]) || 'cloudExport.fix.generic';

/** Where a message belongs: beside the control it is about (UX r7
 *  P-MOB-A66-1: a failed Connect was reported in the last card). */
type NoteSlot = 'connect' | 'disconnect' | 'run' | 'enabled' | 'folder' | 'time' | 'keep' | 'json';

const CONNECT_KEY: Record<Exclude<ConnectOutcome, 'connected'>, I18nKey | null> = {
  cancelled: null,
  'not-configured': 'cloudExport.notConfigured',
  retry: 'cloudExport.connectRetry',
  denied: 'cloudExport.connectDenied',
  failed: 'cloudExport.connectFailed',
};

/** The providers, in the order the screen offers them. */
const PROVIDERS: readonly { id: CloudExportProviderId; name: I18nKey; sub: I18nKey; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'onedrive', name: 'cloudExport.providerOneDrive', sub: 'cloudExport.providerOneDriveSub', icon: 'logo-microsoft' },
  { id: 'googleDrive', name: 'cloudExport.providerGoogleDrive', sub: 'cloudExport.providerGoogleDriveSub', icon: 'logo-google' },
  { id: 'dropbox', name: 'cloudExport.providerDropbox', sub: 'cloudExport.providerDropboxSub', icon: 'logo-dropbox' },
];
const providerName = (id: CloudExportProviderId | undefined): I18nKey =>
  PROVIDERS.find((p) => p.id === id)?.name ?? 'cloudExport.providerOneDrive';

export default function SettingsCloudExport() {
  const t = useT();
  const locale = useLocale();
  const styles = useThemedStyles(createSettingsStyles);
  const local = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const stacked = useStacked(ACCESSIBILITY_FONT_SCALE);
  const { user, isAdmin } = useAuth();
  const enabled = isFeatureOn(FEATURES.cloudExport, { isAdmin });
  const { settings, status, ready, save } = useCloudExport(enabled ? user?.uid : undefined);
  const [scopeMode, setScopeMode] = useState<CloudExportScopeMode>('folder');
  const [choice, setChoice] = useState<CloudExportProviderId | null>(null);
  const [busy, setBusy] = useState<'connect' | 'disconnect' | 'run' | null>(null);
  const [note, setNote] = useState<{ slot: NoteSlot; text: string } | null>(null);
  const [folderText, setFolderText] = useState(settings.folderPath);
  const [timeText, setTimeText] = useState(settings.localTime);
  const [keepText, setKeepText] = useState(String(settings.keep));
  // One error per field: a valid folder must not clear the keep count's error.
  const [errs, setErrs] = useState<Partial<Record<'folder' | 'time' | 'keep', boolean>>>({});
  const keepRef = useRef<TextInput>(null);
  const doneKey = useDoneKeyProps();
  const { width } = useWindowDimensions();

  // Each field follows the stored doc when it arrives or changes elsewhere, on
  // its own: saving one must not put back what is being typed in another.
  useEffect(() => setFolderText(settings.folderPath), [settings.folderPath]);
  useEffect(() => setTimeText(settings.localTime), [settings.localTime]);
  useEffect(() => setKeepText(String(settings.keep)), [settings.keep]);

  if (!enabled) return null;

  // The provider shown: the connected one; before that, the user's pick, else
  // the one saved last.
  const picked: CloudExportProviderId = status.connected && status.provider ? status.provider : choice ?? settings.provider;
  const name = t(providerName(picked));

  const markErr = (field: 'folder' | 'time' | 'keep', bad: boolean) => setErrs((e) => ({ ...e, [field]: bad }));
  const write = (next: CloudExportSettings, slot: NoteSlot) => {
    setNote(null);
    void save(next).catch(() => setNote({ slot, text: t('cloudExport.saveFailed') }));
  };

  const commitFolder = () => {
    const path = normalizeFolderPath(folderText);
    markErr('folder', !path);
    if (path && path !== settings.folderPath) write({ ...settings, folderPath: path }, 'folder');
  };
  const commitTime = (raw: string) => {
    const v = raw.trim();
    const ok = isValidLocalTime(v);
    markErr('time', !ok);
    if (ok && v !== settings.localTime) write({ ...settings, localTime: v }, 'time');
  };
  const commitKeep = () => {
    const n = Number(keepText.trim());
    const ok = Number.isInteger(n) && n >= CLOUD_EXPORT_KEEP_MIN && n <= CLOUD_EXPORT_KEEP_MAX;
    markErr('keep', !ok);
    if (!ok || n === settings.keep) return;
    // Lowering the count deletes older daily files on the next run
    // (`uploadAndPrune` reads `keep` then; nothing deletes on its own clock),
    // so ask BEFORE writing it. The file ledger is server-only, so the exact
    // count is not knowable here: ask whenever an export has ever succeeded.
    if (n < settings.keep && status.lastSuccessAt != null) {
      confirm({
        title: plural(t, locale, 'cloudExport.keepConfirmTitle', n),
        body: t('cloudExport.keepConfirmBody', { provider: name }),
        confirmText: t('cloudExport.keepConfirm'),
        destructive: true,
        onConfirm: () => write({ ...settings, keep: n }, 'keep'),
        onCancel: () => {
          setKeepText(String(settings.keep));
          keepRef.current?.focus();
        },
      });
      return;
    }
    write({ ...settings, keep: n }, 'keep');
  };

  const onConnect = () => {
    if (busy) return;
    haptics.tap();
    setBusy('connect');
    setNote(null);
    void connectProvider(picked, scopeMode)
      .then((o) => {
        if (o === 'connected') {
          haptics.success();
          if (settings.provider !== picked) write({ ...settings, provider: picked }, 'connect');
        } else {
          const key = CONNECT_KEY[o];
          if (key) setNote({ slot: 'connect', text: t(key) });
        }
      })
      .catch(() => setNote({ slot: 'connect', text: t('cloudExport.connectFailed') }))
      .finally(() => setBusy(null));
  };

  const onDisconnect = () => {
    if (busy) return;
    confirm({
      title: t('cloudExport.disconnectTitle', { provider: name }),
      body: t('cloudExport.disconnectBody', { provider: name }),
      confirmText: t('cloudExport.disconnect'),
      destructive: true,
      onConfirm: () => {
        setBusy('disconnect');
        setNote(null);
        void disconnectCloudExport()
          .catch(() => setNote({ slot: 'disconnect', text: t('cloudExport.disconnectFailed') }))
          .finally(() => setBusy(null));
      },
    });
  };

  const onRunNow = () => {
    if (busy) return;
    haptics.tap();
    setBusy('run');
    setNote(null);
    void runCloudExportNow()
      .then((code) => {
        if (code) setNote({ slot: 'run', text: t(errorKey(code), { provider: name }) });
        else {
          haptics.success();
          setNote({ slot: 'run', text: t('cloudExport.exportNowDone', { provider: name }) });
        }
      })
      .finally(() => setBusy(null));
  };

  const when = (ms: number) => formatDate(new Date(ms), locale, { dateStyle: 'medium', timeStyle: 'short' });
  const failure = currentFailure(status);
  const attention =
    status.attention === 'disconnected'
      ? t('cloudExport.attentionDisconnected', { provider: name })
      : status.attention === 'failing'
        ? t('cloudExport.attentionFailing', { remedy: t(remedyKey(failure), { provider: name }) })
        : null;
  const off = !status.connected;

  // When the next file is saved: said under the switch that starts it and in
  // the status card (UX r7 U-WALK-4-1). "First" until one has been saved.
  const next = off ? null : nextExport(new Date(), settings, status);
  const first = status.lastSuccessAt == null;
  const nextLine = !next
    ? null
    : next.soon
      ? t(first ? 'cloudExport.firstSoon' : 'cloudExport.nextSoon')
      : t(first ? 'cloudExport.firstAt' : 'cloudExport.nextAt', {
          when: formatDate(next.at, locale, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: settings.timeZone }),
        });
  const window = timeWindow(settings.localTime);

  // Large text: no word breaks in the middle ("OneDriv / e").
  const wordCap = (text: string, inset = HEADING_INSET) => headingMaxScale('h3', text, width - inset, font.body);
  const noteFor = (slot: NoteSlot) =>
    note?.slot === slot ? (
      <Text
        style={slot === 'run' ? styles.exportMsg : styles.gateErr}
        accessibilityLiveRegion="polite"
        testID={slot === 'run' ? 'cloud-export-message' : `cloud-export-message-${slot}`}
      >
        {note.text}
      </Text>
    ) : null;

  if (!ready) {
    return (
      <SafeAreaView style={styles.screen} edges={['bottom']}>
        <ActivityIndicator style={local.spinner} color={colors.muted} accessibilityLabel={t('cloudExport.title')} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <View style={styles.bannerSlot}>
        <OfflineBanner />
      </View>
      <DetailScrollView contentContainerStyle={styles.body} keyboardAware keyboardShouldPersistTaps="handled" testID="cloud-export-screen">
        {off ? <Text style={local.intro}>{t('cloudExport.intro')}</Text> : null}

        {attention ? (
          <View style={local.attention} accessibilityRole="alert" testID="cloud-export-attention">
            <Text style={local.attentionText}>{attention}</Text>
          </View>
        ) : null}

        {/* ── Status ── leads once connected (UX r7 P-MOB-A56-1): "did my
            data save?" and Export now were in the last card, below the fold. */}
        {off ? null : (
          <>
            <SettingsSection>{t('cloudExport.statusSection')}</SettingsSection>
            <View style={styles.card}>
              <Text style={local.statusLine} testID="cloud-export-last-success">
                {status.lastSuccessAt != null ? t('cloudExport.lastSuccess', { when: when(status.lastSuccessAt) }) : t('cloudExport.never')}
              </Text>
              {failure && status.lastFailureAt != null ? (
                <Text style={styles.gateErr} testID="cloud-export-last-failure">
                  {/* The banner above already says why. */}
                  {t('cloudExport.lastFailure', {
                    when: when(status.lastFailureAt),
                    reason: status.attention === 'failing' ? '' : t(errorKey(failure), { provider: name }),
                  }).trim()}
                </Text>
              ) : null}
              <Text style={styles.rowValue} testID="cloud-export-next">
                {nextLine ?? t('cloudExport.offNote')}
              </Text>
              <Touchable
                style={[styles.secondaryBtn, local.action, busy !== null && styles.exportBtnDisabled]}
                onPress={onRunNow}
                disabled={busy !== null}
                accessibilityRole="button"
                accessibilityLabel={busy === 'run' ? t('cloudExport.exporting') : t('cloudExport.exportNow')}
                accessibilityState={{ disabled: busy !== null, busy: busy === 'run' }}
                testID="cloud-export-run-now"
              >
                <Text style={[styles.secondaryBtnText, local.btnText]} maxFontSizeMultiplier={wordCap(t('cloudExport.exportNow'), BTN_INSET)}>
                  {busy === 'run' ? t('cloudExport.exporting') : t('cloudExport.exportNow')}
                </Text>
              </Touchable>
              {noteFor('run')}
            </View>
          </>
        )}

        {/* ── Where ── */}
        <SettingsSection>{t('cloudExport.whereSection')}</SettingsSection>
        <View style={styles.card}>
          {off ? (
            <View accessibilityRole="radiogroup" accessibilityLabel={t('cloudExport.whereSection')} style={local.providers}>
              {PROVIDERS.map((p, i) => {
                const on = picked === p.id;
                const icon = (
                  <View style={[local.providerIcon, on && local.providerIconOn]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                    <Ionicons name={p.icon} size={20} color={on ? colors.onFill : colors.ink} />
                  </View>
                );
                const radio = (
                  <Ionicons
                    name={on ? 'checkmark-circle' : 'ellipse-outline'}
                    size={22}
                    color={on ? colors.tealSolid : colors.faint}
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                  />
                );
                const text = (
                  <View style={[local.providerText, stacked && local.providerTextStacked]}>
                    <Text style={styles.rowLabel} maxFontSizeMultiplier={wordCap(t(p.name))}>{t(p.name)}</Text>
                    <Text style={styles.rowSub}>{t(p.sub)}</Text>
                  </View>
                );
                return (
                  <Touchable
                    key={p.id}
                    style={[local.provider, stacked && local.providerStacked, i > 0 && local.providerDivided]}
                    onPress={() => {
                      haptics.tap();
                      setNote(null);
                      setChoice(p.id);
                    }}
                    disabled={busy !== null}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on, disabled: busy !== null }}
                    accessibilityLabel={`${t(p.name)}, ${t(p.sub)}`}
                    testID={`cloud-export-provider-${p.id}`}
                  >
                    {/* Large text: the logo and the radio share a line above
                        the name, which then has the card's whole width. */}
                    {stacked ? (
                      <>
                        <View style={local.providerHead}>
                          {icon}
                          {radio}
                        </View>
                        {text}
                      </>
                    ) : (
                      <>
                        {icon}
                        {text}
                        {radio}
                      </>
                    )}
                  </Touchable>
                );
              })}
            </View>
          ) : (
            <View style={[local.connectedRow, stacked && local.providerStacked]} testID="cloud-export-connected">
              <View style={[local.providerIcon, local.providerIconOn]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Ionicons name={PROVIDERS.find((p) => p.id === picked)?.icon ?? 'cloud-outline'} size={20} color={colors.onFill} />
              </View>
              <View style={[local.providerText, stacked && local.providerTextStacked]}>
                <Text style={styles.rowLabel} maxFontSizeMultiplier={wordCap(name)}>{name}</Text>
                <Text style={local.connectedText} maxFontSizeMultiplier={wordCap(t('cloudExport.connected'))} testID="cloud-export-connection">
                  {t('cloudExport.connected')}
                </Text>
              </View>
            </View>
          )}

          {off && picked === 'onedrive' ? (
            <View style={styles.blockDivided}>
              <ChoiceRow<CloudExportScopeMode>
                label={t('cloudExport.access')}
                options={[
                  { key: 'folder', label: t('cloudExport.accessFolder'), testID: 'cloud-export-access-folder' },
                  { key: 'appFolder', label: t('cloudExport.accessAppFolder'), testID: 'cloud-export-access-app' },
                ]}
                value={scopeMode}
                onPick={setScopeMode}
                stacked={stacked}
              />
              <Text style={styles.rowSub}>
                {t(scopeMode === 'appFolder' ? 'cloudExport.accessAppFolderSub' : 'cloudExport.accessFolderSub')}
              </Text>
            </View>
          ) : null}
          {picked === 'googleDrive' ? <Text style={styles.rowSub}>{t('cloudExport.googleDriveAccess')}</Text> : null}
          {picked === 'dropbox' ? <Text style={styles.rowSub}>{t('cloudExport.dropboxAccess', { folder: DROPBOX_APP_FOLDER })}</Text> : null}
          {!off && picked === 'onedrive' && status.scopeMode === 'appFolder' ? (
            <Text style={styles.rowSub}>{t('cloudExport.accessAppFolderSub')}</Text>
          ) : null}

          {off ? (
            <Touchable
              style={[styles.exportBtn, local.action, busy !== null && styles.exportBtnDisabled]}
              onPress={onConnect}
              disabled={busy !== null}
              accessibilityRole="button"
              accessibilityLabel={t('cloudExport.connectTo', { provider: name })}
              accessibilityState={{ disabled: busy !== null, busy: busy === 'connect' }}
              testID="cloud-export-connect"
            >
              <Text style={[styles.exportBtnText, local.btnText]} maxFontSizeMultiplier={wordCap(t('cloudExport.connectTo', { provider: name }), BTN_INSET)}>
                {busy === 'connect' ? t('cloudExport.connecting') : t('cloudExport.connectTo', { provider: name })}
              </Text>
            </Touchable>
          ) : null}
          {noteFor('connect')}
        </View>

        {/* ── Schedule ── nothing can run until a cloud is connected, so its
            controls wait for that (UX r7 U-STATUS-2-1: a live switch read
            "on" over an export that could not happen). */}
        <SettingsSection>{t('cloudExport.scheduleSection')}</SettingsSection>
        {off ? (
          <View style={styles.card}>
            <Text style={styles.rowValue} testID="cloud-export-schedule-locked">
              {t(settings.enabled ? 'cloudExport.schedulePaused' : 'cloudExport.scheduleLocked')}
            </Text>
            {status.lastSuccessAt != null ? (
              <Text style={styles.rowValue} testID="cloud-export-last-success">
                {t('cloudExport.lastSuccess', { when: when(status.lastSuccessAt) })}
              </Text>
            ) : null}
          </View>
        ) : (
          <View style={styles.card}>
            <SwitchRow
              label={t('cloudExport.enable')}
              sub={nextLine ?? t('cloudExport.enableSub')}
              value={settings.enabled}
              onValueChange={(v) => write({ ...settings, enabled: v }, 'enabled')}
              testID="cloud-export-enabled"
            />
            {noteFor('enabled')}

            <View style={[styles.blockDivided, local.field]}>
              <Text style={styles.rowLabel}>{t('cloudExport.folder')}</Text>
              <TextInput
                style={[local.input, local.inputMultiline, errs.folder && styles.gateInputErr]}
                value={folderText}
                onChangeText={setFolderText}
                onEndEditing={commitFolder}
                // Wraps, so a long path is read from its start at any text
                // size; Return still commits it (a path has no line breaks).
                multiline
                submitBehavior="blurAndSubmit"
                returnKeyType="done"
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={400}
                // OneDrive's app-folder grant has no folder of its own; Dropbox's app folder holds this one.
                editable={!(status.provider === 'onedrive' && status.scopeMode === 'appFolder')}
                placeholderTextColor={colors.faint}
                accessibilityLabel={t('cloudExport.folder')}
                accessibilityHint={t('cloudExport.folderHint')}
                testID="cloud-export-folder"
              />
              <Text style={errs.folder ? styles.gateErr : styles.rowSub}>
                {errs.folder ? t('cloudExport.folderInvalid') : t('cloudExport.folderHint')}
              </Text>
              {noteFor('folder')}
            </View>

            <View style={[styles.blockDivided, local.field]}>
              <Text style={styles.rowLabel}>{t('cloudExport.time')}</Text>
              {/* The system's time picker: no keyboard over the field and no
                  format to know (UX r7 A39-1, U-WALK-4-1). The typed field is
                  for a binary without the picker. */}
              <NativeDateField
                mode="time"
                value={wallClockDate(settings.localTime)}
                onChange={(d) => commitTime(timeFromDate(d))}
                accessibilityLabel={t('cloudExport.time')}
                testID="cloud-export-time"
                style={local.timeField}
                fallback={
                  <TextInput
                    style={[local.input, errs.time && styles.gateInputErr]}
                    value={timeText}
                    onChangeText={setTimeText}
                    onEndEditing={() => commitTime(timeText)}
                    selectTextOnFocus
                    keyboardType="numbers-and-punctuation"
                    maxLength={5}
                    accessibilityLabel={t('cloudExport.time')}
                    testID="cloud-export-time"
                  />
                }
              />
              <Text style={errs.time ? styles.gateErr : styles.rowSub}>
                {errs.time
                  ? t('cloudExport.timeInvalid')
                  : t('cloudExport.timeSub', { from: formatTime(window.from, locale), to: formatTime(window.to, locale), zone: settings.timeZone })}
              </Text>
              {noteFor('time')}
            </View>

            <View style={[styles.blockDivided, local.field]}>
              <Text style={styles.rowLabel}>{t('cloudExport.keep')}</Text>
              <TextInput
                ref={keepRef}
                style={[local.input, errs.keep && styles.gateInputErr]}
                value={keepText}
                onChangeText={setKeepText}
                onEndEditing={commitKeep}
                selectTextOnFocus
                keyboardType="number-pad"
                {...doneKey}
                maxLength={3}
                accessibilityLabel={t('cloudExport.keep')}
                testID="cloud-export-keep"
              />
              <Text style={errs.keep ? styles.gateErr : styles.rowSub}>
                {errs.keep ? t('cloudExport.keepInvalid') : t('cloudExport.keepSub')}
              </Text>
              {noteFor('keep')}
            </View>

            <SwitchRow
              label={t('cloudExport.json')}
              sub={t('cloudExport.jsonSub')}
              value={settings.jsonTwin}
              onValueChange={(v) => write({ ...settings, jsonTwin: v }, 'json')}
              testID="cloud-export-json"
              divided
            />
            {noteFor('json')}
          </View>
        )}

        {/* The way out, last and quiet: it was the first screen's most
            prominent button. */}
        {off ? null : (
          <Touchable
            style={[styles.textBtn, local.disconnect, busy !== null && styles.exportBtnDisabled]}
            onPress={onDisconnect}
            disabled={busy !== null}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy !== null, busy: busy === 'disconnect' }}
            testID="cloud-export-disconnect"
          >
            <Text style={styles.deleteLabel} maxFontSizeMultiplier={wordCap(t('cloudExport.disconnectFrom', { provider: name }), SCREEN_INSET)}>
              {t('cloudExport.disconnectFrom', { provider: name })}
            </Text>
          </Touchable>
        )}
        {noteFor('disconnect')}
      </DetailScrollView>
      <ConfirmHost />
    </SafeAreaView>
  );
}

/** The page's gutters, and a card button's gutters + card + button padding. */
const SCREEN_INSET = space.xl * 2;
const BTN_INSET = (space.xl + space.lg + space.lg) * 2 + 4;

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    spinner: { marginTop: space.xl },
    intro: { fontSize: font.body, color: colors.muted, marginBottom: space.md },
    attention: {
      borderWidth: 1,
      borderColor: colors.danger,
      borderRadius: radius.md,
      padding: space.md,
      marginBottom: space.md,
    },
    attentionText: { fontSize: font.body, color: colors.ink },
    field: { gap: space.xs, marginTop: space.md },
    input: {
      minHeight: TARGET,
      paddingHorizontal: space.md,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.lineStrong,
      backgroundColor: colors.inputBg,
      color: colors.ink,
      fontSize: font.body,
    },
    // Two or more lines at large text; one line keeps the target's height.
    inputMultiline: { paddingVertical: space.md, textAlignVertical: 'center' },
    timeField: { alignSelf: 'flex-start', alignItems: 'flex-start' },
    statusLine: { fontSize: font.body, color: colors.ink, fontWeight: '600' },
    action: { marginTop: space.md },
    btnText: { flexShrink: 1, textAlign: 'center' },
    disconnect: { marginTop: space.lg, alignSelf: 'flex-start' },
    providers: { marginVertical: -space.xs },
    provider: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: TARGET + space.md, paddingVertical: space.sm },
    providerStacked: { flexDirection: 'column', alignItems: 'stretch', gap: space.sm },
    providerHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    providerDivided: { borderTopWidth: 1, borderTopColor: colors.line },
    providerIcon: {
      width: 36,
      height: 36,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.inputBg,
    },
    providerIconOn: { backgroundColor: colors.tealSolid },
    providerText: { flex: 1, gap: 2 },
    providerTextStacked: { flex: 0, alignSelf: 'stretch' },
    connectedRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
    connectedText: { fontSize: font.body, color: colors.teal, fontWeight: '600', marginTop: 2 },
  });
