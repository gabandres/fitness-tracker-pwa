/**
 * Where Today scrolls after the account's FIRST-ever log (UX r4
 * ignia-f-30-U-EMPTY-3-1). The first meal row landed below the fold, behind
 * the tab bar, under the one-time cards (the tour offer, "Recorded today"), so
 * the first result was confirmed only by the toast and the ring. Once, after
 * the sheet closes: the meals block is brought up until its bottom clears the
 * tab bar, never so far that its top passes under the header. Later logs do
 * not scroll — the user is where they chose to be.
 *
 * Pure: every number is a layout the screen measured. Null = stay put.
 */
export function firstLogScrollTarget(input: {
  /** The meals block's top and height, in scroll-content coordinates. */
  blockY: number;
  blockH: number;
  /** The scroll view's own height. */
  viewportH: number;
  /** How much of the viewport's bottom the tab bar and the + cover. */
  coveredBottom: number;
  /** The current scroll offset. */
  currentY: number;
  /** Room to keep above the block's top when it is scrolled to. */
  topClear?: number;
}): number | null {
  const { blockY, blockH, viewportH, coveredBottom, currentY } = input;
  if (![blockY, blockH, viewportH, coveredBottom, currentY].every(Number.isFinite) || viewportH <= 0 || blockH <= 0) return null;
  const visible = viewportH - Math.max(0, coveredBottom);
  if (visible <= 0) return null;
  // Already in view: the whole block sits above the covered band.
  if (blockY + blockH <= currentY + visible) return null;
  const bottomIn = blockY + blockH - visible;
  const topKept = blockY - Math.max(0, input.topClear ?? 0);
  const target = Math.max(0, Math.min(bottomIn, topKept));
  return target > currentY ? Math.round(target) : null;
}
