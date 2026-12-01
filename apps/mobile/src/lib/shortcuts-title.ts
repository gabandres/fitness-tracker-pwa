import { Platform } from 'react-native';
import type { I18nKey } from '@/i18n';

/**
 * The name of Settings → Shortcuts' one row AND of the page it opens (S25 R4
 * SET-1): where the picked Quick add meals can be logged from without opening
 * Ignia. It was "Log without opening Ignia" on the row and "Quick add" on the
 * page — and "Quick add" also names the Add sheet's meals, so the page read
 * as the list itself. Each platform names its own surfaces: the home-screen
 * widget and Siri on iOS, the widget and the Quick Settings tile on Android
 * (ADR-0020). One constant, so the row and the header cannot drift apart.
 */
export const SHORTCUTS_TITLE_KEY: I18nKey = Platform.OS === 'ios' ? 'settings.shortcutsIos' : 'settings.shortcuts';
