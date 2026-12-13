import Ionicons from '@/components/Icon';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useT } from '@/i18n';
import * as haptics from '@/lib/haptics';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';

/**
 * Whether Today offers the morning weigh-in (UX r2
 * ignia-walk-weigh-in-U-EFF-1-1): it took 4 steps (Body tab, "Update today's
 * weight", type, Save) from the screen the app opens on. Only for someone who
 * weighs in (a weigh-in on an earlier day), only until today has one, and not
 * while the home plan's check-in row already asks for it.
 */
export function showLogWeightRow(p: {
  weighedInBeforeToday: boolean;
  todayWeightLb: number | null;
  planCheckIn: boolean;
}): boolean {
  return p.weighedInBeforeToday && p.todayWeightLb == null && !p.planCheckIn;
}

/** One compact row; the tap opens Body's weigh-in sheet on today (the same
 *  `weigh` route Siri and Trends use), so type and Save are steps 2 and 3. */
export function LogWeightRow({ onPress }: { onPress: () => void }) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      style={styles.row}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityHint={t('today.logWeightHint')}
      testID="today-log-weight"
    >
      <Ionicons name="scale-outline" size={18} color={colors.muted} />
      <View style={styles.main}>
        <Text style={styles.title}>{t('today.logWeight')}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.faint} />
    </TouchableOpacity>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      minHeight: TARGET,
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      paddingHorizontal: space.lg,
      paddingVertical: space.sm,
    },
    main: { flex: 1 },
    title: { fontSize: font.body, color: colors.ink, fontWeight: '600' },
  });
