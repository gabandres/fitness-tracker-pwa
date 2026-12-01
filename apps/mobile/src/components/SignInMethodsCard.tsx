import type Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import {
  Alert,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { confirm } from '@/components/ConfirmSheet';
import { ConnectRow } from '@/components/ConnectRow';
import { useAuth } from '@/lib/auth';
import { LinkError, type LinkableProvider } from '@/lib/link-error';
import { type I18nKey, useT } from '@/i18n';
import * as haptics from '@/lib/haptics';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space } from '@/theme';

/**
 * "Sign-in methods" — connect Google / Apple / a password to the account you
 * are ALREADY signed into.
 *
 * Why this exists separately from the sign-in screen's collision handling:
 * that path only fires when the provider hands back the same email the account
 * already has. Apple's **Hide My Email** returns a `@privaterelay.appleid.com`
 * address, so it never collides — Firebase just creates a second, unrelated
 * account. Linking from inside a session is the only mechanism that covers it.
 */
export function SignInMethodsCard() {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const { user, linkedProviders, linkProvider, linkPassword, unlinkProvider, appleAvailable } =
    useAuth();
  const [busy, setBusy] = useState<LinkableProvider | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [password, setPassword] = useState('');

  if (!user) return null;

  const hasPassword = linkedProviders.includes('password');
  const isLast = linkedProviders.length <= 1;
  // The only method left (S25 r5 SET-3): a tag where Disconnect would be,
  // not a greyed button and a caption explaining it.
  const onlyTag = { label: t('signInMethods.onlyTag'), a11y: t('signInMethods.onlyTagA11y') };

  function reportLinkError(e: unknown) {
    const code = e instanceof LinkError ? e.code : 'failed';
    // A cancelled picker is a decision, not a failure — say nothing.
    if (code === 'cancelled') return;
    const key: I18nKey =
      code === 'credential-in-use'
        ? 'signInMethods.errInUse'
        : code === 'already-linked'
          ? 'signInMethods.errAlready'
          : code === 'requires-recent-login'
            ? 'signInMethods.errStale'
            : code === 'last-provider'
              ? 'signInMethods.errLast'
              : code === 'unavailable'
                ? 'signInMethods.errUnavailable'
                : code === 'weak-password'
                  ? 'signInMethods.errWeakPassword'
                  : 'signInMethods.errGeneric';
    Alert.alert(t('signInMethods.errTitle'), t(key));
  }

  async function connect(provider: Exclude<LinkableProvider, 'password'>) {
    setBusy(provider);
    // Async bodies with `.catch`/`.finally` chained on, here and in the two
    // handlers below, not try statements: the React Compiler skips a component
    // holding `try/finally`. `busy` still clears on every path.
    await (async () => {
      await linkProvider(provider);
      haptics.success();
    })()
      .catch((e: unknown) => {
        reportLinkError(e);
      })
      .finally(() => {
        setBusy(null);
      });
  }

  function confirmDisconnect(provider: LinkableProvider, label: string) {
    confirm({
      title: t('signInMethods.disconnectTitle'),
      body: t('signInMethods.disconnectBody', { provider: label }),
      confirmText: t('signInMethods.disconnect'),
      destructive: true,
      onConfirm: () => {
        void (async () => {
          setBusy(provider);
          await (async () => {
            await unlinkProvider(provider);
          })()
            .catch((e: unknown) => {
              reportLinkError(e);
            })
            .finally(() => {
              setBusy(null);
            });
        })();
      },
    });
  }

  async function submitPassword() {
    setBusy('password');
    await (async () => {
      await linkPassword(password);
      setPassword('');
      setPasswordOpen(false);
      haptics.success();
    })()
      .catch((e: unknown) => {
        reportLinkError(e);
      })
      .finally(() => {
        setBusy(null);
      });
  }

  function renderRow(
    provider: Exclude<LinkableProvider, 'password'>,
    label: string,
    icon: keyof typeof Ionicons.glyphMap,
  ) {
    const connected = linkedProviders.includes(provider);
    // The shared connect row (S25 R2 SET-4) — the same name, status line and
    // button Connected apps uses. Its spoken name says WHICH account
    // ("Disconnect Google"): "Disconnect" alone, three times down the card,
    // said nothing (S21-2).
    return (
      <ConnectRow
        key={provider}
        icon={icon}
        secondary
        name={label}
        connected={connected}
        onPress={() => (connected ? confirmDisconnect(provider, label) : void connect(provider))}
        busy={busy === provider}
        locked={connected && isLast ? onlyTag : null}
        actionTestID={
          connected && isLast
            ? `signin-methods-only-${provider}`
            : connected
              ? `signin-methods-disconnect-${provider}`
              : `signin-methods-connect-${provider}`
        }
      />
    );
  }

  return (
    <>
      <Text style={styles.section} accessibilityRole="header">{t('signInMethods.section')}</Text>
      <View style={styles.card}>
        {/* Says what linking DOES before offering it — connecting a second
            method is meaningless to most people until you say it's the same
            account either way. */}
        <Text style={styles.explainer}>{t('signInMethods.explainer')}</Text>

        {renderRow('google.com', 'Google', 'logo-google')}
        {/* Apple sign-in is iOS-only (and absent in Expo Go), so the row would
            be a dead button anywhere else. */}
        {appleAvailable && Platform.OS === 'ios'
          ? renderRow('apple.com', 'Apple', 'logo-apple')
          : null}

        <ConnectRow
          icon="mail-outline"
          secondary
          name={t('signInMethods.password')}
          connected={hasPassword}
          onPress={() =>
            hasPassword ? confirmDisconnect('password', t('signInMethods.password')) : setPasswordOpen((v) => !v)
          }
          busy={busy === 'password'}
          locked={hasPassword && isLast ? onlyTag : null}
          expanded={hasPassword ? undefined : passwordOpen}
          actionTestID={
            hasPassword && isLast
              ? 'signin-methods-only-password'
              : hasPassword
                ? 'signin-methods-disconnect-password'
                : 'signin-methods-add-password'
          }
        />

        {passwordOpen && !hasPassword ? (
          <View style={styles.passwordBox}>
            <Text style={styles.rowSub}>
              {t('signInMethods.passwordHint', { email: user.email ?? '' })}
            </Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              placeholder={t('signInMethods.passwordPlaceholder')}
              placeholderTextColor={colors.faint}
              // A placeholder is gone once there is a value; the label is not.
              accessibilityLabel={t('signInMethods.passwordPlaceholder')}
              testID="signin-methods-password-input"
            />
            <TouchableOpacity
              style={[styles.submit, password.length === 0 && styles.submitDisabled]}
              disabled={password.length === 0 || busy === 'password'}
              onPress={submitPassword}
              accessibilityRole="button"
              accessibilityState={{ disabled: password.length === 0 || busy === 'password' }}
              testID="signin-methods-password-submit"
            >
              <Text style={styles.submitText}>{t('signInMethods.savePassword')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

      </View>
    </>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    section: {
      fontSize: font.small,
      color: colors.muted,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.5,
      marginTop: space.lg,
      marginBottom: space.xs,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.line,
      padding: space.lg,
      gap: space.md,
    },
    // No fixed `lineHeight` (S25 SET-1): with one, iOS measured the paragraph
    // a line short and clipped its last words mid-word ("…shared with the
    // provide"). The system line height scales with the text, too.
    explainer: { fontSize: font.small, color: colors.muted, alignSelf: 'stretch' },
    rowSub: { fontSize: font.small, color: colors.faint, marginTop: 2 },
    passwordBox: { gap: space.sm },
    input: {
      borderWidth: 1,
      // A field's edge is a control boundary (WCAG 1.4.11, 3:1).
      borderColor: colors.lineStrong,
      borderRadius: radius.md,
      backgroundColor: colors.inputBg,
      color: colors.ink,
      paddingHorizontal: space.md,
      paddingVertical: space.sm,
      fontSize: font.body,
    },
    submit: {
      backgroundColor: colors.ink,
      borderRadius: radius.md,
      paddingVertical: space.sm,
      minHeight: 48,
      justifyContent: 'center',
      alignItems: 'center',
    },
    submitDisabled: { opacity: 0.4 },
    submitText: { color: colors.onInk, fontWeight: '700', fontSize: font.body },
  });
