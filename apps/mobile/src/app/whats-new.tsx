import Ionicons from '@/components/Icon';
import { type Href, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeInUp, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Flame } from '@/components/Flame';
import { HeaderBack, needsDrawnBack, useDetailHeaderOptions } from '@/components/DetailHeader';
import { activeTravel, dayBoundaryOf, dayKeyAt, homePlanOf, nutritionWindowToday, travelPeriodsOf, type ProteinFirstProfile } from '@macrolog/core';
import { useT } from '@/i18n';
import { useAuth } from '@/lib/auth';
import * as haptics from '@/lib/haptics';
import { PressScale } from '@/lib/motion';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { markWhatsNewSeen, type WhatsNewHref, whatsNewItemsFor } from '@/lib/whatsNew';
import { font, motion, radius, space, TARGET, type } from '@/theme';

/**
 * What changed, once per release — a screen, not a card.
 *
 * ## Why it stopped being a banner
 *
 * The banner on Today was a 14-pt paragraph in a card competing with the
 * rings for the one Nudge slot. Release notes are the one message a person
 * reads with attention exactly once, and a paragraph at caption size under a
 * dismiss cross is the shape of something to swipe past. This is built like
 * the tour: a root route so it takes the whole screen, the mark at the top,
 * one list of what changed with an icon well per item, and one button at
 * the bottom. No pages, no dots — it is three sentences.
 *
 * ## When it opens
 *
 * `shouldAutoOpenWhatsNew` in `lib/whatsNew.ts` decides — once per
 * `WHATS_NEW_VERSION`, only from the tab root, never over onboarding or the
 * tour, and never on a fresh install (everything is new to someone who just
 * arrived; that is what the tour is for). `useWhatsNewOnce` in the tab
 * layout performs the navigation.
 *
 * ## The one thing it keeps from the banner
 *
 * The feedback line. A release is the moment someone notices what is
 * missing, and the banner's "tell me" link was the standing invitation; it
 * moves here rather than disappearing.
 */

/** The icon well beside each item. Fixed: nothing on the row derives from
 *  it, it only has to hold one symbol at a size that reads at arm's length. */
const WELL = 44;

/** The `from` param Settings' row opens this with (S25 r7 SET-12):
 *  `/whats-new?from=settings` in `app/settings.tsx`. */
const WHATS_NEW_FROM_SETTINGS = 'settings';

export default function WhatsNew() {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const router = useRouter();
  // Opened from its Settings row (S25 r7 SET-12) it is a sub-screen like the
  // rest, so it wears the shared detail header: the back circle, the swipe.
  // The once-per-release open stays full screen with Continue alone.
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromSettings = from === WHATS_NEW_FROM_SETTINGS;
  const detailHeader = useDetailHeaderOptions();
  // Protein first already in effect today (the setting, a plan or a trip):
  // its item says so instead of offering to turn it on (UX r2
  // ignia-p-whats-new-U-OTHER-1). The three sources `proteinFirstForDay`
  // reads, without the targets it needs only for its figures.
  const { profile } = useAuth();
  const pfProfile = profile as ProteinFirstProfile | null;
  const todayKey = dayKeyAt(new Date(), dayBoundaryOf(profile));
  const proteinFirstOn =
    pfProfile?.proteinFirst === true ||
    nutritionWindowToday(homePlanOf(pfProfile), todayKey) != null ||
    activeTravel(todayKey, travelPeriodsOf(pfProfile)) != null;
  // Opening it on purpose is reading it: a swipe back must not leave the
  // automatic open still owed.
  useEffect(() => {
    if (fromSettings) void markWhatsNewSeen();
  }, [fromSettings]);

  /** Back to what is underneath: Today after the once-per-release open, and
   *  Settings when it was opened from there (S25 SET-2, a row of its own) —
   *  `replace('/(app)')` dropped the reader on Today from either. Popping
   *  takes this screen off the stack, so hardware back still cannot land on
   *  it again; a cold open with nothing beneath goes to Today. */
  function leave() {
    haptics.tap();
    void markWhatsNewSeen();
    if (router.canGoBack()) router.back();
    else router.replace('/(app)');
  }

  /** An item's "where it lives" link: seen, then the screen itself in this
   *  one's place, so back returns to what was under What's new. */
  function openLink(href: WhatsNewHref) {
    haptics.tap();
    void markWhatsNewSeen();
    if (href === '/add') {
      router.replace({ pathname: '/(app)', params: { openAdd: String(Date.now()) } } as Href);
      return;
    }
    // Opened FROM Settings, "Turn on Protein first" goes back to it (S25 r21
    // WN-4): a replace put a second Settings where What's new was, and back
    // then landed on an identical Settings.
    if (href === '/settings' && fromSettings && router.canGoBack()) {
      router.back();
      return;
    }
    router.replace(href as Href);
  }

  const rowEnter = (i: number) =>
    FadeInUp.duration(motion.dur.slow).delay(180 + i * (motion.stagger + 15)).reduceMotion(ReduceMotion.System);

  return (
    <SafeAreaView style={styles.screen} edges={fromSettings ? ['bottom'] : ['top', 'bottom']} testID="whats-new">
      {fromSettings ? (
        <Stack.Screen
          options={{
            ...detailHeader,
            // A sub-screen titled like the rest (S25 r13 SHL-1): the header
            // carries the name, so the big heading below is not repeated.
            title: t('whatsNew.title'),
            headerLeft: needsDrawnBack(router.canGoBack())
              ? () => <HeaderBack testID="whats-new-back" onPress={leave} />
              : undefined,
          }}
        />
      ) : null}
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Animated.View
          entering={FadeInDown.duration(motion.dur.slow).reduceMotion(ReduceMotion.System)}
          style={styles.head}
        >
          <Flame size={72} spark={false} />
          {fromSettings ? null : (
            <Text style={styles.title} accessibilityRole="header">{t('whatsNew.title')}</Text>
          )}
          <Text style={styles.subtitle}>{t('whatsNew.subtitle')}</Text>
        </Animated.View>

        <View style={styles.card}>
          {whatsNewItemsFor(Platform.OS).map((item, i) => (
            <Animated.View
              key={item.titleKey}
              entering={rowEnter(i)}
              style={[styles.row, i > 0 && styles.rowDivider]}
              testID={`whats-new-item-${i}`}
            >
              <View style={styles.well}>
                <Ionicons
                  name={item.icon}
                  size={22}
                  // Teal, the page's secondary accent (S25 r7 SET-16): coral
                  // icons beside the flame and the teal links were a third.
                  color={colors.teal}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>{t(item.titleKey)}</Text>
                <Text style={styles.rowBody}>{t(item.bodyKey)}</Text>
                {item.link?.onWhenProteinFirst && proteinFirstOn ? (
                  <Text style={styles.rowBody} testID={`whats-new-on-${i}`}>{t(item.link.onWhenProteinFirst)}</Text>
                ) : item.link ? (
                  <PressScale
                    style={styles.link}
                    scaleTo={0.96}
                    onPress={() => openLink(item.link!.href)}
                    accessibilityRole="link"
                    testID={`whats-new-link-${i}`}
                  >
                    <Text style={styles.linkText}>
                      {t(fromSettings && item.link.labelKeyInSettings ? item.link.labelKeyInSettings : item.link.labelKey)}
                    </Text>
                  </PressScale>
                ) : null}
              </View>
            </Animated.View>
          ))}
        </View>
      </ScrollView>

      <Animated.View
        entering={FadeInUp.duration(motion.dur.slow).delay(420).reduceMotion(ReduceMotion.System)}
        style={styles.footer}
      >
        {/* One way out (S25 r13 SHL-1): from Settings that is the header's
            back, so Continue is only for the once-per-release open. */}
        {fromSettings ? null : (
          <PressScale
            style={styles.cta}
            scaleTo={0.98}
            onPress={leave}
            accessibilityRole="button"
            testID="whats-new-continue"
          >
            <Text style={styles.ctaText}>{t('whatsNew.continue')}</Text>
          </PressScale>
        )}
        <PressScale
          style={styles.feedback}
          scaleTo={0.96}
          onPress={() => {
            haptics.tap();
            void markWhatsNewSeen();
            router.replace('/feedback');
          }}
          accessibilityRole="button"
          testID="whats-new-feedback"
        >
          <Text style={styles.feedbackText}>{t('feedback.whatsNewPrompt')}</Text>
        </PressScale>
      </Animated.View>
    </SafeAreaView>
  );
}

const createStyles = ({ colors, shadow }: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.paper },
    scroll: {
      flexGrow: 1,
      justifyContent: 'center',
      paddingHorizontal: space.xl,
      paddingTop: space.xxl,
      paddingBottom: space.xl,
      gap: space.xl,
      width: '100%',
      maxWidth: 480,
      alignSelf: 'center',
    },
    head: { alignItems: 'center', gap: space.sm },
    title: { fontFamily: type.display, fontSize: 28, lineHeight: 34, color: colors.ink, marginTop: space.sm, textAlign: 'center' },
    subtitle: { fontSize: font.body, lineHeight: font.body * 1.4, color: colors.muted, textAlign: 'center' },
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.line,
      paddingHorizontal: space.lg,
    },
    // Top-aligned (S25 R3 SET-8): centred, the icon floated in the middle of
    // a five-line paragraph, beside no line in particular. Now it sits by the
    // item's title; the nudge centres the 44 well on the title's first line.
    row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.lg },
    rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
    well: {
      width: WELL,
      height: WELL,
      borderRadius: WELL / 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.tealSoft,
      marginTop: -space.xs,
    },
    rowText: { flex: 1, gap: 2 },
    rowTitle: { fontFamily: type.heading, fontSize: font.body, color: colors.ink },
    // `body`, not `small` — this is the sentence the screen exists for.
    rowBody: { fontSize: font.body - 1, lineHeight: (font.body - 1) * 1.4, color: colors.muted },
    footer: {
      paddingHorizontal: space.xl,
      paddingTop: space.md,
      paddingBottom: space.md,
      gap: space.sm,
      width: '100%',
      maxWidth: 480,
      alignSelf: 'center',
    },
    cta: {
      backgroundColor: colors.ink,
      borderRadius: radius.md,
      paddingVertical: space.lg,
      alignItems: 'center',
      ...shadow.e2,
    },
    ctaText: { color: colors.onInk, fontSize: font.body, fontWeight: '700' },
    feedback: { alignItems: 'center', justifyContent: 'center', minHeight: TARGET, paddingVertical: space.sm },
    // The item's link: teal, as the feedback line — a secondary action, a
    // full target tall, flush with the body text it follows.
    link: { alignSelf: 'flex-start', minHeight: TARGET, justifyContent: 'center' },
    linkText: { fontSize: font.body - 1, color: colors.teal, fontWeight: '700' },
    feedbackText: { fontSize: font.small, color: colors.teal, fontWeight: '700' },
  });
