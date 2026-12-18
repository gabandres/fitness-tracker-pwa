import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Glyph } from '@/components/charts/Glyph';
import { Touchable } from '@/components/Touchable';
import { usePersistedTab } from '@/hooks/usePersistedTab';
import * as haptics from '@/lib/haptics';
import { useThemedStyles, useTheme, type Theme } from '@/lib/theme-context';
import { font, space, TARGET } from '@/theme';

const FOLD_STATES = ['open', 'closed'] as const;

/** Where one fold's state is kept: AsyncStorage, per device (`usePersistedTab`). */
export const trendsFoldKey = (id: string) => `trends.card.${id}`;

/**
 * A less-used Trends card below the main chart: its title as a row, its body
 * behind a tap (owner, 2026-12-18, t-trends-M-LEN-2-1). Closed until opened,
 * then remembered per card. The same row as "Sleep, water and fasting".
 *
 * A card draws this only once it has something to show, so a card with no data
 * leaves no empty row. `minHeight`, never `height`: the title wraps at large
 * text sizes.
 */
export function TrendsFold({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [state, setState] = usePersistedTab(trendsFoldKey(id), FOLD_STATES, 'closed');
  const open = state === 'open';
  return (
    <View>
      <Touchable
        onPress={() => { haptics.tap(); setState(open ? 'closed' : 'open'); }}
        style={styles.toggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={title}
        testID={`trends-fold-${id}`}
      >
        <Text style={styles.title} accessibilityRole="header">{title}</Text>
        <Glyph ios={open ? 'chevron.up' : 'chevron.down'} android={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
      </Touchable>
      {open ? children : null}
    </View>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, minHeight: TARGET, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
    title: { flex: 1, fontSize: font.body, color: colors.ink, fontWeight: '700' },
  });
