import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, type TextInput, TouchableOpacity, View } from 'react-native';
import type { LogEntry, MealType } from '@macrolog/core';
import { BottomSheet } from '@/components/BottomSheet';
import { KeyboardBar, useKeyboardBarId, useKeyboardBarProps } from '@/components/KeyboardBar';
import { SheetHeader } from '@/components/SheetHeader';
import { SheetTextInput } from '@/components/SheetTextInput';
import { useT } from '@/i18n';
import { announce } from '@/lib/a11y';
import * as haptics from '@/lib/haptics';
import { useTheme, useThemedStyles, type Theme } from '@/lib/theme-context';
import { font, radius, space, TARGET } from '@/theme';

/**
 * "Estimated meal" (travel mode, 2026-10-26; named "Eyeballed meal" until S25
 * r13 VAC-4 — the stored value is still `eyeballed`): a meal with no label, no scale
 * and no database entry — name it, size it by eye, log it. The sizes are the
 * owner's defaults (S ≈ 300 kcal / 20 g protein, M ≈ 550 / 35, L ≈ 850 / 45)
 * and every number stays editable on the entry. The row is stored with
 * `estimateQuality: 'eyeballed'` (and `proteinFirst` when the plate was built
 * from its protein), so the export and any later analysis can tell it apart
 * from a weighed meal. The maintenance fit never reads a travel day anyway.
 */
export const EYEBALL_SIZES = {
  S: { kcal: 300, protein: 20 },
  M: { kcal: 550, protein: 35 },
  L: { kcal: 850, protein: 45 },
} as const;
export type EyeballSize = keyof typeof EYEBALL_SIZES;

/** The size the sheet opens on: S for a snack, M for a meal (S25 r24 V23-2 —
 *  the trip's Snack fallback opened on a 550 kcal dinner-sized M, so one tap
 *  on Log it logged a dinner as a snack). Exported for the test. */
export function eyeballOpenSize(mealType: MealType | null | undefined): EyeballSize {
  return mealType === 'snack' ? 'S' : 'M';
}

/** The entry an eyeballed meal saves as. Exported for the test. */
export function eyeballEntry(input: { name: string; kcal: number; protein: number; proteinFirst: boolean; mealType?: MealType | null }): LogEntry {
  return {
    calories: Math.round(input.kcal),
    protein: Math.round(input.protein),
    ...(input.name.trim() ? { mealLabel: input.name.trim() } : {}),
    // The home plan's slot (S25 r14 F2): an estimated Lunch logged at 7 PM is
    // Lunch. Without one the write path's clock default applies, as before.
    ...(input.mealType ? { mealType: input.mealType } : {}),
    estimateQuality: 'eyeballed',
    ...(input.proteinFirst ? { proteinFirst: true } : {}),
  };
}

const parse = (v: string) => {
  const x = Number(v.replace(',', '.'));
  return Number.isFinite(x) ? x : NaN;
};

export function EyeballMealSheet({
  visible,
  onClose,
  onSave,
  initialName = '',
  mealType = null,
  slotLabel,
}: {
  visible: boolean;
  onClose: () => void;
  onSave: (entry: LogEntry) => Promise<unknown>;
  /** The name the field opens with ("Lunch (estimated)", the home plan's
   *  estimated-meal days, 2026-11-18). */
  initialName?: string;
  /** The diary slot the entry is filed under (the home plan's slot); null → the clock's. */
  mealType?: MealType | null;
  /** The plan's own name for that slot ("Lunch"), for the hint. */
  slotLabel?: string;
}) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const [name, setName] = useState(initialName);
  const openSize = eyeballOpenSize(mealType);
  const [size, setSize] = useState<EyeballSize>(openSize);
  const [kcal, setKcal] = useState(String(EYEBALL_SIZES[openSize].kcal));
  const [protein, setProtein] = useState(String(EYEBALL_SIZES[openSize].protein));
  useEffect(() => {
    if (!visible) return;
    setName(initialName);
    // Each opening starts on the slot's own size (V23-2).
    setSize(openSize);
    setKcal(String(EYEBALL_SIZES[openSize].kcal));
    setProtein(String(EYEBALL_SIZES[openSize].protein));
  }, [visible, initialName, openSize]);
  // Off until the user says so (S25 r14 F6): on by default it asserted a fact
  // about the plate nobody had stated.
  const [proteinFirst, setProteinFirst] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // ‹ › Done over the number pad (S25 r13 VAC-15): iOS number pads have no
  // Return key, so the keyboard had no way off it. One bar per field.
  const kcalRef = useRef<TextInput>(null);
  const proteinRef = useRef<TextInput>(null);
  const kcalBarId = useKeyboardBarId('eyeball-kcal');
  const proteinBarId = useKeyboardBarId('eyeball-protein');
  const kcalBar = useKeyboardBarProps(kcalBarId);
  const proteinBar = useKeyboardBarProps(proteinBarId);

  const k = parse(kcal);
  const p = parse(protein);
  const valid = k >= 0 && k < 20000 && p >= 0 && p < 1000;

  function pick(s: EyeballSize) {
    haptics.selection();
    setSize(s);
    setKcal(String(EYEBALL_SIZES[s].kcal));
    setProtein(String(EYEBALL_SIZES[s].protein));
  }

  function reset() {
    setName('');
    pick(openSize);
    setProteinFirst(false);
    setFailed(false);
  }

  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await onSave(eyeballEntry({ name, kcal: k, protein: p, proteinFirst, mealType }));
      haptics.success();
      reset();
      onClose();
    } catch {
      setFailed(true);
      announce(t('travel.eyeball.saveErr'));
    }
    setBusy(false);
  }

  // "Log it" on the number pad's bar (S25 r14 F7): the pad covered the CTA.
  const logAction = { label: t('travel.eyeball.save'), onPress: () => void save(), disabled: !valid || busy };

  return (
    <BottomSheet visible={visible} onClose={onClose} native detents="fit" backdropTestID="eyeball-backdrop">
      {/* A visible Cancel (S25 r13 VAC-16), as every other sheet has. */}
      <SheetHeader
        title={t('travel.eyeball.title')}
        leading={{ label: t('common.cancel'), onPress: onClose, testID: 'eyeball-cancel' }}
      />
      {/* The sizes, not the title again, and where it lands (S25 r14 F11). */}
      <Text style={styles.hint} testID="eyeball-hint">
        {mealType && slotLabel ? `${t('travel.eyeball.logsInto', { slot: slotLabel })} ` : ''}
        {t('travel.eyeball.hint')}
      </Text>

      {/* A visible label (S25 r13 VAC-7): the placeholder alone vanished
          once the field had a name in it. */}
      <Text style={styles.nameLabel}>{t('travel.eyeball.name')}</Text>
      <SheetTextInput
        style={styles.input}
        placeholder={t('travel.eyeball.namePlaceholder')}
        placeholderTextColor={colors.faint}
        value={name}
        onChangeText={setName}
        maxLength={100}
        accessibilityLabel={t('travel.eyeball.name')}
        testID="eyeball-name"
      />

      <View style={styles.sizes} accessibilityRole="radiogroup">
        {(Object.keys(EYEBALL_SIZES) as EyeballSize[]).map((s) => (
          <TouchableOpacity
            key={s}
            style={[styles.size, size === s && styles.sizeOn]}
            onPress={() => pick(s)}
            accessibilityRole="radio"
            accessibilityState={{ selected: size === s }}
            accessibilityLabel={t('travel.eyeball.sizeA11y', { size: s, kcal: EYEBALL_SIZES[s].kcal, protein: EYEBALL_SIZES[s].protein })}
            testID={`eyeball-size-${s}`}
          >
            <Text style={[styles.sizeLetter, size === s && styles.sizeLetterOn]}>{s}</Text>
            {/* "300 kcal" over "20 g protein": a bare "300" carried no unit
                (S25 r18 V16-6), "20 g" did not say of what (S25 r21 V20-3),
                and the one-line form wrapped against the chip's left edge
                (S25 r22 V21-2). Two centred lines, one per number. */}
            <Text style={[styles.sizeSub, size === s && styles.sizeLetterOn]}>
              {`${EYEBALL_SIZES[s].kcal} ${t('trends.kcalUnit')}`}
            </Text>
            <Text style={[styles.sizeSub, size === s && styles.sizeLetterOn]}>
              {t('entry.proteinAmount', { n: EYEBALL_SIZES[s].protein })}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.numbers}>
        <View style={styles.field}>
          <Text style={styles.label}>{t('travel.eyeball.kcal')}</Text>
          <SheetTextInput
            ref={kcalRef}
            style={styles.input}
            keyboardType="number-pad"
            value={kcal}
            onChangeText={setKcal}
            selectTextOnFocus
            accessibilityLabel={t('travel.eyeball.kcal')}
            testID="eyeball-kcal"
            {...kcalBar}
          />
          <KeyboardBar nativeID={kcalBarId} onNext={() => proteinRef.current?.focus()} action={logAction} />
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>{t('travel.eyeball.protein')}</Text>
          <SheetTextInput
            ref={proteinRef}
            style={styles.input}
            keyboardType="number-pad"
            value={protein}
            onChangeText={setProtein}
            selectTextOnFocus
            accessibilityLabel={t('travel.eyeball.protein')}
            testID="eyeball-protein"
            {...proteinBar}
          />
          <KeyboardBar nativeID={proteinBarId} onPrev={() => kcalRef.current?.focus()} action={logAction} />
        </View>
      </View>

      {failed ? (
        <Text style={styles.err} accessibilityRole="alert">{t('travel.eyeball.saveErr')}</Text>
      ) : null}

      <TouchableOpacity
        style={[styles.save, !valid && styles.saveDisabled]}
        onPress={save}
        disabled={!valid || busy}
        accessibilityRole="button"
        accessibilityState={{ disabled: !valid || busy, busy }}
        testID="eyeball-save"
      >
        {busy ? <ActivityIndicator color={colors.onInk} /> : <Text style={styles.saveText}>{t('travel.eyeball.save')}</Text>}
      </TouchableOpacity>

      {/* Below "Log it", not between the numbers and it (S25 r17 N8): a
          switch that changes no number sat three lines above the one action. */}
      <View style={styles.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.switchLabel}>{t('travel.eyeball.proteinFirst')}</Text>
          {/* What the switch records, and only that (S25 r13 VAC-6): the
              entry's `proteinFirst` flag is kept for the export and read by
              nothing else. */}
          <Text style={styles.switchHint}>{t('travel.eyeball.proteinFirstHint')}</Text>
        </View>
        <Switch
          value={proteinFirst}
          onValueChange={setProteinFirst}
          accessibilityLabel={t('travel.eyeball.proteinFirst')}
          accessibilityHint={t('travel.eyeball.proteinFirstHint')}
          testID="eyeball-protein-first"
        />
      </View>
    </BottomSheet>
  );
}

const createStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    hint: { fontSize: font.small, color: colors.muted, marginTop: space.xs, marginBottom: space.md },
    input: {
      backgroundColor: colors.inputBg,
      borderWidth: 1,
      borderColor: colors.lineStrong,
      borderRadius: radius.md,
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      fontSize: font.body,
      color: colors.ink,
    },
    sizes: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
    size: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: space.sm,
      paddingHorizontal: space.xs,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.lineStrong,
      minHeight: TARGET,
      justifyContent: 'center',
    },
    sizeOn: { backgroundColor: colors.ink, borderColor: colors.ink },
    sizeLetter: { fontSize: font.h3, fontWeight: '800', color: colors.ink },
    sizeLetterOn: { color: colors.onInk },
    sizeSub: { fontSize: font.tiny, color: colors.muted, textAlign: 'center' },
    numbers: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
    field: { flex: 1, gap: space.xs },
    label: { fontSize: font.small, color: colors.muted },
    nameLabel: { fontSize: font.small, color: colors.muted, marginBottom: space.xs },
    switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, marginTop: space.md, minHeight: TARGET },
    switchLabel: { fontSize: font.body, color: colors.ink },
    switchHint: { fontSize: font.small, color: colors.muted },
    err: { fontSize: font.small, color: colors.danger, marginTop: space.xs, textAlign: 'center' },
    save: {
      backgroundColor: colors.ink,
      borderRadius: radius.md,
      paddingVertical: space.lg,
      alignItems: 'center',
      marginTop: space.lg,
      minHeight: 56,
      justifyContent: 'center',
    },
    saveDisabled: { opacity: 0.4 },
    saveText: { color: colors.onInk, fontWeight: '700', fontSize: font.h3 },
  });
