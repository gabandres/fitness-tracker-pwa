import { withUnit } from '@macrolog/core';
import { useUnitSystem } from '@/lib/use-unit-system';
import { Glossary, type GlossarySection } from './Glossary';

/** Term keys under `train.glossary.*`; each has a matching `…Body` entry, so
 *  adding a term is one line here and two per locale. */
const SECTIONS: GlossarySection[] = [
  // `structure` sits beside `cluster` because ADR-0041 made the structure the
  // FIRST thing a template card asks for, and it decides how the engine reads
  // every future session of that lift. The picker explains each option
  // inline; this is the same answer for someone who arrived at the word
  // from the logger instead.
  // `myoRep` follows `cluster`: "Myo-rep clusters by muscle" counts only
  // these, and a straight-set lifter needs the word to know why it reads empty
  // (train-ux H12). `repRange` follows `progression`, which reads against it.
  //
  // S25 Train-13: the words a first session meets come FIRST, one sentence
  // each; the program and progression machinery is a collapsed section at the
  // end, opened by its heading.
  { title: 'train.glossary.sectionBasics', terms: ['prev', 'rir', 'setTypes', 'rest', 'suggest', 'pr', 'volume', 'topSet'] },
  { title: 'train.glossary.sectionPlates', terms: ['perSide', 'short', 'warmupPct'] },
  // ADR-0025. `ringKcal` is the one entry here that answers a question the UI
  // otherwise raises and never resolves: the block shows a calorie number and
  // the day's budget never moves. Leaving that unexplained reads as a bug.
  { title: 'train.glossary.sectionCardio', terms: ['cardioBlock', 'modality', 'rpe', 'zone2', 'ringKcal'] },
  {
    title: 'train.glossary.sectionAdvanced',
    // `miniSet` (S25 r3 TR-14): the cluster starter's one-line description
    // says "mini-sets", and nothing defined the word on its own.
    terms: ['structure', 'cluster', 'miniSet', 'myoRep', 'superset', 'gymBusy', 'progression', 'repRange', 'calibration', 'deload', 'rotation', 'e1rm'],
    collapsed: true,
  },
];

/** One detent: the glossary opens at full height. */
const FULL_HEIGHT = [1];

/**
 * Plain-language definitions for the Train tab's vocabulary — RIR, set types,
 * clusters, auto-progression, e1RM, volume, plate math, and (ADR-0025) the
 * cardio terms.
 *
 * The logger is dense with terms that only read as obvious to someone who
 * already trains that way: a user asked what RIR meant, and RIR was one of ten
 * undefined words on the same screen. Opened from the "?" on the Train header
 * and from the active session, so the answer is one tap from the question.
 *
 * The rendering moved to `./Glossary` when Today and Trends needed the same
 * thing (UX_AUDIT F6). This file is now just the Train word list — which is
 * all it ever should have been.
 */
export function TrainGlossary({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  // "Last: 135 lb × 8" — with the unit, in the account's own, as the closed
  // cards print it (S25 r6 TR-12: the example read "135 × 8").
  const metric = useUnitSystem() === 'metric';
  const termParams = { prev: { example: `${withUnit(metric ? 60 : 135, metric ? 'kg' : 'lb')} × 8` } };
  return (
    <Glossary
      visible={visible}
      onClose={onClose}
      titleKey="train.glossary.title"
      introKey="train.glossary.intro"
      prefix="train.glossary"
      sections={SECTIONS}
      termParams={termParams}
      testID="train-glossary-title"
      // Full height (S25 r4 TR-15): the longest glossary opened at half and
      // cut "Rest timer" off mid-list; nothing behind it needs to stay seen.
      detents={FULL_HEIGHT}
    />
  );
}
