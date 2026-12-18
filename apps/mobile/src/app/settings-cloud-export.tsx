import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@/components/Icon';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  CLOUD_EXPORT_KEEP_MAX,
  CLOUD_EXPORT_KEEP_MIN,
  currentFailure,
  isValidLocalTime,
  normalizeFolderPath,
  type CloudExportProviderId,
  type CloudExportScopeMode,
  type CloudExportSettings,
} from '@macrolog/core';
import { ConfirmHost, confirm } from '@/components/ConfirmSheet';
import { DetailScrollView } from '@/components/DetailHeader';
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
import { formatDate } from '@/lib/date-format';
import { FEATURES, isFeatureOn } from '@/lib/features';
import { ACCESSIBILITY_FONT_SCALE, useStacked } from '@/lib/font-scale';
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
  const [message, setMessage] = useState<string | null>(null);
  const [folderText, setFolderText] = useState(settings.folderPath);
  const [timeText, setTimeText] = useState(settings.localTime);
  const [keepText, setKeepText] = useState(String(settings.keep));
  const [fieldErr, setFieldErr] = useState<'folder' | 'time' | 'keep' | null>(null);
  const keepRef = useRef<TextInput>(null);

  // The fields follow the stored doc when it arrives or changes elsewhere.
  useEffect(() => {
    setFolderText(settings.folderPath);
    setTimeText(settings.localTime);
    setKeepText(String(settings.keep));
  }, [settings.folderPath, settings.localTime, settings.keep]);

  if (!enabled) return null;

  // The provider shown: the connected one; before that, the user's pick, else
  // the one saved last.
  const picked: CloudExportProviderId = status.connected && status.provider ? status.provider : choice ?? settings.provider;
  const name = t(providerName(picked));

  const write = (next: CloudExportSettings) => {
    setMessage(null);
    void save(next).catch(() => setMessage(t('cloudExport.saveFailed')));
  };

  const commitFolder = () => {
    const path = normalizeFolderPath(folderText);
    if (!path) return setFieldErr('folder');
    setFieldErr(null);
    if (path !== settings.folderPath) write({ ...settings, folderPath: path });
  };
  const commitTime = () => {
    const v = timeText.trim();
    if (!isValidLocalTime(v)) return setFieldErr('time');
    setFieldErr(null);
    if (v !== settings.localTime) write({ ...settings, localTime: v });
  };
  const commitKeep = () => {
    const n = Number(keepText.trim());
    if (!Number.isInteger(n) || n < CLOUD_EXPORT_KEEP_MIN || n > CLOUD_EXPORT_KEEP_MAX) return setFieldErr('keep');
    setFieldErr(null);
    if (n === settings.keep) return;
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
        onConfirm: () => write({ ...settings, keep: n }),
        onCancel: () => {
          setKeepText(String(settings.keep));
          keepRef.current?.focus();
        },
      });
      return;
    }
    write({ ...settings, keep: n });
  };

  const onConnect = () => {
    if (busy) return;
    haptics.tap();
    setBusy('connect');
    setMessage(null);
    void connectProvider(picked, scopeMode)
      .then((o) => {
        if (o === 'connected') {
          haptics.success();
          if (settings.provider !== picked) write({ ...settings, provider: picked });
        } else {
          const key = CONNECT_KEY[o];
          if (key) setMessage(t(key));
        }
      })
      .catch(() => setMessage(t('cloudExport.connectFailed')))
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
        void disconnectCloudExport()
          .catch(() => setMessage(t('cloudExport.err.generic')))
          .finally(() => setBusy(null));
      },
    });
  };

  const onRunNow = () => {
    if (busy) return;
    haptics.tap();
    setBusy('run');
    setMessage(null);
    void runCloudExportNow()
      .then((code) => {
        if (code) setMessage(t(errorKey(code), { provider: name }));
        else {
          haptics.success();
          setMessage(t('cloudExport.exportNowDone', { provider: name }));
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
        ? t('cloudExport.attentionFailing')
        : null;
  const off = !status.connected;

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
      <DetailScrollView contentContainerStyle={styles.body} testID="cloud-export-screen">
        <Text style={local.intro}>{t('cloudExport.intro')}</Text>

        {attention ? (
          <View style={local.attention} accessibilityRole="alert" testID="cloud-export-attention">
            <Text style={local.attentionText}>{attention}</Text>
          </View>
        ) : null}

        {/* ── Where ── */}
        <SettingsSection>{t('cloudExport.whereSection')}</SettingsSection>
        <View style={styles.card}>
          {off ? (
            <View accessibilityRole="radiogroup" accessibilityLabel={t('cloudExport.whereSection')} style={local.providers}>
              {PROVIDERS.map((p, i) => {
                const on = picked === p.id;
                return (
                  <Touchable
                    key={p.id}
                    style={[local.provider, i > 0 && local.providerDivided]}
                    onPress={() => {
                      haptics.tap();
                      setMessage(null);
                      setChoice(p.id);
                    }}
                    disabled={busy !== null}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on, disabled: busy !== null }}
                    accessibilityLabel={`${t(p.name)}, ${t(p.sub)}`}
                    testID={`cloud-export-provider-${p.id}`}
                  >
                    <View style={[local.providerIcon, on && local.providerIconOn]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                      <Ionicons name={p.icon} size={20} color={on ? colors.onFill : colors.ink} />
                    </View>
                    <View style={local.providerText}>
                      <Text style={styles.rowLabel}>{t(p.name)}</Text>
                      <Text style={styles.rowSub}>{t(p.sub)}</Text>
                    </View>
                    <Ionicons
                      name={on ? 'checkmark-circle' : 'ellipse-outline'}
                      size={22}
                      color={on ? colors.tealSolid : colors.faint}
                      accessibilityElementsHidden
                      importantForAccessibility="no"
                    />
                  </Touchable>
                );
              })}
            </View>
          ) : (
            <View style={local.connectedRow} testID="cloud-export-connected">
              <View style={[local.providerIcon, local.providerIconOn]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Ionicons name={PROVIDERS.find((p) => p.id === picked)?.icon ?? 'cloud-outline'} size={20} color={colors.onFill} />
              </View>
              <View style={local.providerText}>
                <Text style={styles.rowLabel}>{name}</Text>
                <Text style={local.connectedText} testID="cloud-export-connection">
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

          <Touchable
            style={[off ? styles.exportBtn : styles.secondaryBtn, local.action, busy !== null && styles.exportBtnDisabled]}
            onPress={off ? onConnect : onDisconnect}
            disabled={busy !== null}
            accessibilityRole="button"
            accessibilityLabel={off ? t('cloudExport.connectTo', { provider: name }) : t('cloudExport.disconnect')}
            accessibilityState={{ disabled: busy !== null, busy: busy === 'connect' || busy === 'disconnect' }}
            testID={off ? 'cloud-export-connect' : 'cloud-export-disconnect'}
          >
            <Text style={off ? styles.exportBtnText : styles.secondaryBtnText}>
              {busy === 'connect' ? t('cloudExport.connecting') : off ? t('cloudExport.connectTo', { provider: name }) : t('cloudExport.disconnect')}
            </Text>
          </Touchable>
        </View>

        {/* ── Schedule ── */}
        <SettingsSection>{t('cloudExport.scheduleSection')}</SettingsSection>
        <View style={styles.card}>
          <SwitchRow
            label={t('cloudExport.enable')}
            sub={t('cloudExport.enableSub')}
            value={settings.enabled}
            onValueChange={(v) => write({ ...settings, enabled: v })}
            testID="cloud-export-enabled"
          />

          <View style={[styles.blockDivided, local.field]}>
            <Text style={styles.rowLabel}>{t('cloudExport.folder')}</Text>
            <TextInput
              style={[local.input, fieldErr === 'folder' && styles.gateInputErr]}
              value={folderText}
              onChangeText={setFolderText}
              onEndEditing={commitFolder}
              onSubmitEditing={commitFolder}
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
            <Text style={fieldErr === 'folder' ? styles.gateErr : styles.rowSub}>
              {fieldErr === 'folder' ? t('cloudExport.folderInvalid') : t('cloudExport.folderHint')}
            </Text>
          </View>

          <View style={[styles.blockDivided, local.field]}>
            <Text style={styles.rowLabel}>{t('cloudExport.time')}</Text>
            <TextInput
              style={[local.input, fieldErr === 'time' && styles.gateInputErr]}
              value={timeText}
              onChangeText={setTimeText}
              onEndEditing={commitTime}
              onSubmitEditing={commitTime}
              keyboardType="numbers-and-punctuation"
              maxLength={5}
              accessibilityLabel={t('cloudExport.time')}
              testID="cloud-export-time"
            />
            <Text style={fieldErr === 'time' ? styles.gateErr : styles.rowSub}>
              {fieldErr === 'time'
                ? t('cloudExport.timeInvalid')
                : t('cloudExport.timeSub', { time: settings.localTime, zone: settings.timeZone })}
            </Text>
          </View>

          <View style={[styles.blockDivided, local.field]}>
            <Text style={styles.rowLabel}>{t('cloudExport.keep')}</Text>
            <TextInput
              ref={keepRef}
              style={[local.input, fieldErr === 'keep' && styles.gateInputErr]}
              value={keepText}
              onChangeText={setKeepText}
              onEndEditing={commitKeep}
              onSubmitEditing={commitKeep}
              keyboardType="number-pad"
              maxLength={3}
              accessibilityLabel={t('cloudExport.keep')}
              testID="cloud-export-keep"
            />
            <Text style={fieldErr === 'keep' ? styles.gateErr : styles.rowSub}>
              {fieldErr === 'keep' ? t('cloudExport.keepInvalid') : t('cloudExport.keepSub')}
            </Text>
          </View>

          <SwitchRow
            label={t('cloudExport.json')}
            sub={t('cloudExport.jsonSub')}
            value={settings.jsonTwin}
            onValueChange={(v) => write({ ...settings, jsonTwin: v })}
            testID="cloud-export-json"
            divided
          />
        </View>

        {/* ── Last run ── */}
        <SettingsSection>{t('cloudExport.lastRunSection')}</SettingsSection>
        <View style={styles.card}>
          <Text style={styles.rowValue} testID="cloud-export-last-success">
            {status.lastSuccessAt != null ? t('cloudExport.lastSuccess', { when: when(status.lastSuccessAt) }) : t('cloudExport.never')}
          </Text>
          {failure && status.lastFailureAt != null ? (
            <Text style={styles.gateErr} testID="cloud-export-last-failure">
              {t('cloudExport.lastFailure', { when: when(status.lastFailureAt), reason: t(errorKey(failure), { provider: name }) })}
            </Text>
          ) : null}
          <Touchable
            style={[styles.secondaryBtn, local.action, (off || busy !== null) && styles.exportBtnDisabled]}
            onPress={onRunNow}
            disabled={off || busy !== null}
            accessibilityRole="button"
            accessibilityLabel={busy === 'run' ? t('cloudExport.exporting') : t('cloudExport.exportNow')}
            accessibilityState={{ disabled: off || busy !== null, busy: busy === 'run' }}
            testID="cloud-export-run-now"
          >
            <Text style={styles.secondaryBtnText}>{busy === 'run' ? t('cloudExport.exporting') : t('cloudExport.exportNow')}</Text>
          </Touchable>
          {message ? (
            <Text style={styles.exportMsg} accessibilityLiveRegion="polite" testID="cloud-export-message">
              {message}
            </Text>
          ) : null}
        </View>
      </DetailScrollView>
      <ConfirmHost />
    </SafeAreaView>
  );
}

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
    action: { marginTop: space.md },
    providers: { marginVertical: -space.xs },
    provider: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: TARGET + space.md, paddingVertical: space.sm },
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
    connectedRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
    connectedText: { fontSize: font.body, color: colors.teal, fontWeight: '600', marginTop: 2 },
  });
