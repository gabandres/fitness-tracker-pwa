import { useEffect, useState } from 'react';
import Ionicons from '@/components/Icon';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { BottomSheet, NATIVE_SHEETS } from './BottomSheet';
import { SheetHeader } from './SheetHeader';
import { Touchable } from './Touchable';
import { useT, type I18nKey } from '@/i18n';
import { useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, space, TARGET } from '@/theme';

/**
 * Plain-language definitions for one screen's vocabulary, in a bottom sheet
 * opened from a "?" in that screen's header.
 *
 * This was `TrainGlossary`, built for the lifting terms after a user asked
 * what RIR meant. UX_AUDIT F6 is the same finding on the two most-viewed
 * panels: Today leads with `0 / 2,323 kcal` and `maintenance 2,723`, Trends
 * with a **MEASURED** badge, *Maintenance estimate* and *73% logging
 * completeness*, and not one of them is defined anywhere in the app. Rather
 * than invent a second way to explain a word, the Train component was
 * generalised and the "?" put on all three headers — same icon, same place,
 * same sheet.
 *
 * A term is one entry in a `GlossarySection` plus two strings per locale
 * (`<prefix>.<term>` and `<prefix>.<term>Body`).
 */

/** One detent: every glossary opens at full height (S25 r11 TB-8). At the
 *  half detent the Trends and Body sheets cut a definition mid-line with no
 *  cue that more was below; the native sheet sizes its scroll area to the
 *  full height, so a bottom fade would sit off screen at half. */
const FULL_HEIGHT = [1];

export interface GlossarySection {
  title: I18nKey;
  terms: string[];
  /** Closed until its heading is tapped (S25 Train-13): the advanced words a
   *  first-time reader does not need before the basics. */
  collapsed?: boolean;
}

/**
 * A definition's first sentence and the rest (S25 r21 GL-3). It ends at the
 * first ". ", "? " or "! " that a capital, a digit or an opening quote
 * follows, so "0.82 g" and a range's "2,600–2,850" never split it.
 */
export function splitLead(body: string): [string, string] {
  const m = /^(.+?[.!?])\s+(?=[A-ZÀ-Ý0-9"“«¿¡(])/.exec(body);
  return m ? [m[1], body.slice(m[0].length)] : [body, ''];
}

export function Glossary({
  visible,
  onClose,
  titleKey,
  introKey,
  lead,
  prefix,
  sections,
  termParams,
  testID,
  detents = FULL_HEIGHT,
}: {
  visible: boolean;
  onClose: () => void;
  titleKey: I18nKey;
  introKey: I18nKey;
  /** One line answering the question the reader tapped in with, above
   *  everything else (S25 r13 GLOS-2: the hero opened a wall of text). */
  lead?: string;
  /** i18n namespace the term keys hang off, e.g. `train.glossary`. */
  prefix: string;
  sections: GlossarySection[];
  /** Values for a term's definition, by term (Body's "{n} of {days}"). */
  termParams?: Record<string, Record<string, string | number>>;
  testID?: string;
  /** Native detents. Default full height (Train since S25 r4 TR-15, all since r11 TB-8). */
  detents?: number[];
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  // Scrolled: a hairline under the title (S25 r22 TRN-43), as the tab headers
  // have — terms ran under "Training terms" with no edge, a heading cut in two.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (!visible) {
      setOpened(new Set());
      setScrolled(false);
    }
  }, [visible]);

  // `backdropTestID` is the same affordance EntrySheet has carried since it was
  // written. Without it a flow can only dismiss this sheet by tapping a
  // COORDINATE, and that is viewport-dependent: the Train glossary is the
  // longest of the three, and on a 360x720dp screen its panel reaches to ~8% of
  // the screen height — so the `50%,8%` tap the suite used landed on the sheet
  // rather than the backdrop. The sheet stayed open over the tab bar and the
  // run died two steps later at "Tap on Today", which reads like a broken tab
  // bar. Measured on the LG G6 2026-08-23.
  //
  // The suite still dismisses by coordinate (`50%,5%`) because the device runs
  // the published OTA bundle and this id is not in it yet;
  // `.maestro/regression/19-glossary.yaml` says to switch once a bundle
  // carrying it ships.
  //
  // `native` since 2026-10-04: on iOS this is a real `UISheetPresentationController`
  // (it opened at half height to keep the numbers visible behind it, until
  // S25 r11 TB-8 — see FULL_HEIGHT). Android and
  // tests keep the JS sheet, unchanged. The native sheet sizes its own content,
  // so the scroll area FILLS it there instead of capping at 460dp — a cap
  // inside a full-height detent would leave half the sheet empty.
  return (
    <BottomSheet visible={visible} onClose={onClose} backdropTestID="glossary-backdrop" native detents={detents}>
      {/* A visible Done beside the title (train-ux H7): the sheet drags to a
          full-height detent where the grabber was the only way out. It IS
          `SheetHeader` now (S25 AX-6): its own row broke "Glosario" mid-word
          beside Done at AX sizes, where the shared header stacks. The title
          keeps its own testID, which the glossary flows and tests read. */}
      <SheetHeader
        title={t(titleKey)}
        titleTestID={testID}
        trailing={{ label: t('common.done'), onPress: onClose, testID: testID ? `${testID}-done` : undefined }}
      />
      {/* The intro scrolls WITH the terms (S25 r12 GLOS-1): pinned above
          the scroll, the definitions slid under it and read as cut mid-line. */}
      <View style={[styles.edge, scrolled && styles.edgeOn]} testID={scrolled ? 'glossary-header-edge' : undefined} />
      <ScrollView
        nestedScrollEnabled
        style={NATIVE_SHEETS ? styles.scrollNative : styles.scroll}
        contentContainerStyle={styles.scrollBody}
        scrollEventThrottle={32}
        onScroll={(e) => {
          const next = e.nativeEvent.contentOffset.y > 2;
          if (next !== scrolled) setScrolled(next);
        }}
        testID={testID ? `${testID}-scroll` : undefined}
      >
        {lead ? <Text style={styles.lead} testID="glossary-lead">{lead}</Text> : null}
        <Text style={styles.intro}>{t(introKey)}</Text>
        {sections.map((section) => {
          const closed = section.collapsed === true && !opened.has(section.title);
          return (
          <View key={section.title} style={styles.section}>
            {/* A single-section glossary does not need a heading telling the
                reader what the only group is. A collapsed one's heading is
                the button that opens it. */}
            {section.collapsed ? (
              <Touchable
                style={styles.sectionToggle}
                onPress={() => setOpened((cur) => {
                  const next = new Set(cur);
                  if (next.has(section.title)) next.delete(section.title);
                  else next.add(section.title);
                  return next;
                })}
                accessibilityRole="button"
                accessibilityState={{ expanded: !closed }}
                testID={`glossary-section-${section.title}`}
              >
                <Text style={[styles.sectionLabel, { marginBottom: 0 }]}>{t(section.title)}</Text>
                <Ionicons name={closed ? 'chevron-forward' : 'chevron-down'} size={14} color={styles.sectionLabel.color} accessibilityElementsHidden importantForAccessibility="no" />
              </Touchable>
            ) : sections.length > 1 ? (
              <Text style={styles.sectionLabel} accessibilityRole="header">{t(section.title)}</Text>
            ) : null}
            {(closed ? [] : section.terms).map((term) => {
              const name = t(`${prefix}.${term}` as I18nKey);
              const body = t(`${prefix}.${term}Body` as I18nKey, termParams?.[term]);
              const [answer, rest] = splitLead(body);
              // One screen-reader stop per term, name then definition — it
              // was two swipes, the name alone first (train-ux H12).
              return (
                <View key={term} style={styles.term} accessible accessibilityLabel={`${name}. ${body}`}>
                  <Text style={styles.termName}>{name}</Text>
                  {/* The answer first, in ink; the detail after it muted
                      (S25 r21 GL-3): every definition was one grey block. */}
                  <Text style={styles.termBody}>
                    <Text style={styles.termAnswer}>{answer}</Text>
                    {rest ? ` ${rest}` : null}
                  </Text>
                </View>
              );
            })}
          </View>
          );
        })}
      </ScrollView>
    </BottomSheet>
  );
}

const createStyles = ({ colors }: Theme) => StyleSheet.create({
  lead: { fontSize: font.body, color: colors.ink, marginBottom: space.sm },
  intro: { fontSize: font.small, color: colors.muted, marginBottom: space.md },
  // Capped so a long glossary scrolls inside the sheet instead of pushing the
  // sheet past its own maxHeight and clipping the last terms.
  scroll: { maxHeight: 460, marginTop: space.xs },
  scrollNative: { flex: 1, marginTop: space.xs },
  edge: { height: StyleSheet.hairlineWidth, marginTop: space.xs, backgroundColor: 'transparent' },
  edgeOn: { backgroundColor: colors.line },
  // Clear of the scroll indicator (S25 r18 TRN-20): long lines ran under it.
  scrollBody: { paddingBottom: space.md, paddingRight: space.sm },
  section: { marginBottom: space.lg },
  sectionToggle: { minHeight: TARGET, flexDirection: 'row', alignItems: 'center', gap: space.xs, marginBottom: space.xs },
  sectionLabel: {
    fontSize: font.tiny,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: colors.muted,
    marginBottom: space.sm,
  },
  term: { marginBottom: space.md },
  termName: { fontSize: font.body, fontWeight: '700', color: colors.ink },
  termBody: { fontSize: font.small, color: colors.muted, marginTop: 2, lineHeight: 19 },
  termAnswer: { color: colors.ink, fontWeight: '600' },
});
