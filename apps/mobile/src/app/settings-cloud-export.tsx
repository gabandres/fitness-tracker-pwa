import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  CLOUD_EXPORT_KEEP_MAX,
  CLOUD_EXPORT_KEEP_MIN,
  currentFailure,
  isValidLocalTime,
  normalizeFolderPath,
  type CloudExportScopeMode,
  type CloudExportSettings,
} from '@macrolog/core';
import { ConfirmHost, confirm } from '@/components/ConfirmSheet';
import { DetailScrollView } from '@/components/DetailHeader';
import { OfflineBanner } from '@/components/OfflineBanner';
import { Touchable } from '@/components/Touchable';
import { ChoiceRow, SettingsSection, SwitchRow, createSettingsStyles } from '@/components/settings/SettingsParts';
import { type I18nKey, useLocale, useT } from '@/i18n';
import { useAuth } from '@/lib/auth';
import {
  connectOneDrive,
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
  failed: 'cloudExport.connectFailed',
};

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
  const [busy, setBusy] = useState<'connect' | 'disconnect' | 'run' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [folderText, setFolderText] = useState(settings.folderPath);
  const [timeText, setTimeText] = useState(settings.localTime);
  const [keepText, setKeepText] = useState(String(settings.keep));
  const [fieldErr, setFieldErr] = useState<'folder' | 'time' | 'keep' | null>(null);

  // The fields follow the stored doc when it arrives or changes elsewhere.
  useEffect(() => {
    setFolderText(settings.folderPath);
    setTimeText(settings.localTime);
    setKeepText(String(settings.keep));
  }, [settings.folderPath, settings.localTime, settings.keep]);

  if (!enabled) return null;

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
    if (n !== settings.keep) write({ ...settings, keep: n });
  };

  const onConnect = () => {
    if (busy) return;
    haptics.tap();
    setBusy('connect');
    setMessage(null);
    void connectOneDrive(scopeMode)
      .then((o) => {
        if (o === 'connected') haptics.success();
        else {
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
      title: t('cloudExport.disconnectTitle'),
      body: t('cloudExport.disconnectBody'),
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
        if (code) setMessage(t(errorKey(code)));
        else {
          haptics.success();
          setMessage(t('cloudExport.exportNowDone'));
        }
      })
      .finally(() => setBusy(null));
  };

  const when = (ms: number) => formatDate(new Date(ms), locale, { dateStyle: 'medium', timeStyle: 'short' });
  const failure = currentFailure(status);
  const attention =
    status.attention === 'disconnected'
      ? t('cloudExport.attentionDisconnected')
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
          <View style={styles.rowText}>
            <Text style={styles.rowLabel}>{t('cloudExport.providerOneDrive')}</Text>
            <Text style={styles.rowValue} testID="cloud-export-connection">
              {status.connected ? t('cloudExport.connected') : t('cloudExport.notConnected')}
            </Text>
            <Text style={styles.rowSub} testID="cloud-export-coming-soon">
              {t('cloudExport.comingSoon', { names: `${t('cloudExport.providerGoogleDrive')}, ${t('cloudExport.providerDropbox')}` })}
            </Text>
          </View>

          {off ? (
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
          ) : status.scopeMode === 'appFolder' ? (
            <Text style={styles.rowSub}>{t('cloudExport.accessAppFolderSub')}</Text>
          ) : null}

          <Touchable
            style={[off ? styles.exportBtn : styles.secondaryBtn, local.action, busy !== null && styles.exportBtnDisabled]}
            onPress={off ? onConnect : onDisconnect}
            disabled={busy !== null}
            accessibilityRole="button"
            accessibilityLabel={off ? t('cloudExport.connect') : t('cloudExport.disconnect')}
            accessibilityState={{ disabled: busy !== null, busy: busy === 'connect' || busy === 'disconnect' }}
            testID={off ? 'cloud-export-connect' : 'cloud-export-disconnect'}
          >
            <Text style={off ? styles.exportBtnText : styles.secondaryBtnText}>
              {busy === 'connect' ? t('cloudExport.connecting') : off ? t('cloudExport.connect') : t('cloudExport.disconnect')}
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
              editable={status.scopeMode !== 'appFolder'}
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
              {t('cloudExport.lastFailure', { when: when(status.lastFailureAt), reason: t(errorKey(failure)) })}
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
  });
