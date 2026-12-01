import { SafeAreaView } from 'react-native-safe-area-context';
import { QuickAddCard } from '@/components/QuickAddCard';
import { DetailScrollView } from '@/components/DetailHeader';
import { useThemedStyles } from '@/lib/theme-context';
import { createSettingsStyles } from '@/components/settings/SettingsParts';

/**
 * Settings → Shortcuts (S25 R3 SET-1, renamed R4): which Quick add meals the home-screen
 * widget, the Quick Settings tile and Siri can log (ADR-0020).
 *
 * It was an inline card on the main Settings page — a heading, a paragraph,
 * every Quick add meal as a row and two hints — the longest single block on a
 * page that ran to four and a half screens. The main page now has one row that
 * says how many of the three are picked; the picker is here, unchanged.
 */
export default function SettingsQuickAdd() {
  const styles = useThemedStyles(createSettingsStyles);
  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <DetailScrollView contentContainerStyle={[styles.body, styles.subPageBody]} testID="settings-quick-add-page">
        <QuickAddCard />
      </DetailScrollView>
    </SafeAreaView>
  );
}
