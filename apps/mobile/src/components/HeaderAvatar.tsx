import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useT } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { ACCESSIBILITY_FONT_SCALE, useStacked } from '@/lib/font-scale';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, TARGET } from '@/theme';

/** Initials from a display name or email — "Ana Ruiz" → "AR", "e2e@x" → "E2". */
function initials(name: string | null | undefined): string {
  const s = (name ?? '').trim();
  if (!s) return '?';
  const at = s.indexOf('@');
  const base = at > 0 ? s.slice(0, at) : s;
  const parts = base.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return base.slice(0, 2).toUpperCase();
}

/**
 * Account avatar that doubles as the Settings entry point, shown top-right on
 * every primary screen so Settings is always one tap away (parity with the web
 * header). Renders the provider profile photo (Google today; Microsoft/Apple
 * when those populate photoURL) and falls back to initials.
 *
 * A gear badge sits on its corner (S25 SET-6): a monogram ("DT") alone did not
 * say "Settings" to anyone who had not already found it there, and it was the
 * only way in. The button is a full platform target (it measured 37dp on
 * Android, inside a 10dp hitSlop the target audit does not count), and its
 * name is "Settings" — the visible picture is the person, the badge the place.
 *
 * At accessibility text sizes the word itself shows under the picture (S25 R2
 * settings discovery): someone who reads at that size is exactly who a
 * monogram with a 17 dp badge fails. Capped at 1.3× — it is chrome, and the
 * header row has to keep its title. The hint says what is behind it.
 */
export function HeaderAvatar() {
  const t = useT();
  const { user } = useAuth();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const photo = user?.photoURL ?? null;
  const label = user?.displayName || user?.email || null;
  const showWord = useStacked(ACCESSIBILITY_FONT_SCALE);

  return (
    <TouchableOpacity
      onPress={() => router.push('/settings')}
      testID="settings-open"
      style={styles.target}
      accessibilityRole="button"
      accessibilityLabel={t('nav.settings')}
      accessibilityHint={t('nav.settingsHint')}
      // A 34dp circle does not grow with Dynamic Type, so iOS's large-content
      // viewer (long-press at accessibility sizes) is how it gets bigger.
      accessibilityShowsLargeContentViewer
      accessibilityLargeContentTitle={t('nav.settings')}
    >
      <View style={styles.face}>
        {photo ? (
          <Image source={{ uri: photo }} style={styles.img} />
        ) : (
          // The circle is fixed dp and the letters were not: at the largest
          // text sizes the initials scaled straight out of it, and a
          // `lineHeight` equal to the circle pinned them off-centre as they
          // grew (UX_AUDIT Today review #9). Centred by flexbox now, capped, and
          // shrunk to fit as the last resort — a two-letter monogram is a
          // picture, not text anyone needs to read larger.
          <View style={styles.initialsWrap}>
            <Text
              style={styles.initials}
              maxFontSizeMultiplier={1.2}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
            >
              {initials(label)}
            </Text>
          </View>
        )}
        <View style={styles.badge} testID="settings-open-gear">
          <Ionicons
            name="settings-sharp"
            size={BADGE - 6}
            color={colors.ink}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        </View>
      </View>
      {showWord ? (
        <Text style={styles.word} maxFontSizeMultiplier={1.3} numberOfLines={1} testID="settings-open-word">
          {t('nav.settings')}
        </Text>
      ) : null}
    </TouchableOpacity>
  );
}

const SIZE = 34;
const BADGE = 17;
// `flexShrink: 0` on both faces is load-bearing, not defensive tidiness. This
// sits last in a `space-between` header row, so when that row overflows it is
// the avatar that gets squeezed — and it is the ONLY entry point to Settings on
// every primary screen. Measured on a OnePlus 8T (360dp) 2026-09-04: the Today
// header needed 1,200px of a 1,080px screen and the avatar rendered 54px wide
// against its declared 102px, clipped by the screen edge with the header's own
// 24dp right padding consumed entirely. A control must never be what gives.
const createStyles = ({ colors }: Theme) => StyleSheet.create({
  target: { minWidth: TARGET, minHeight: TARGET, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  face: { width: SIZE, height: SIZE, flexShrink: 0 },
  img: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 1, borderColor: colors.line, flexShrink: 0 },
  initialsWrap: {
    width: SIZE,
    height: SIZE,
    flexShrink: 0,
    borderRadius: SIZE / 2,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  word: { fontSize: font.tiny, color: colors.ink, fontWeight: '700', marginTop: 6 },
  initials: {
    color: colors.ink,
    fontSize: font.small,
    fontWeight: '800',
    textAlign: 'center',
  },
  // On the circle's lower-right edge, ringed in the canvas so it reads as a
  // badge on the avatar, not a second icon beside it.
  badge: {
    position: 'absolute',
    right: -5,
    bottom: -4,
    width: BADGE,
    height: BADGE,
    borderRadius: BADGE / 2,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
