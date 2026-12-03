import { useRef, useState } from 'react';

/**
 * Where a sheet's scrolling form may come to rest (S25 r7 TL-1).
 *
 * The Add / Edit entry form scrolls under a header. Graders read it as clipped
 * three rounds running, and the cause was never the scrolling itself: it was
 * WHERE a drag could stop. `snapToOffsets` put every rest at a row's top, but a
 * form that overflowed by a few points clamped a fling at that overflow — 15pt
 * on the Edit sheet — and left the macro captions cut in half.
 *
 * So the end of the scroll is made a row boundary too:
 *  - content that fits once its bottom padding shrinks (to `minPad`) gets that
 *    padding, and does not scroll at all;
 *  - content whose end falls between two snap points is padded down to the
 *    next one, so the last rest is a row top;
 *  - past the last snap point the form scrolls freely, like any list.
 *
 * `natural` is the content's height WITHOUT its bottom padding.
 */
export function fitForm(m: {
  natural: number;
  viewH: number;
  /** Ascending row tops a drag may rest on; 0 first. */
  snaps: number[];
  basePad: number;
  minPad: number;
}): number {
  const { natural, viewH, snaps, basePad, minPad } = m;
  if (viewH <= 0 || natural <= 0) return basePad;
  const max = natural + basePad - viewH;
  if (max <= 0) return basePad;
  if (natural + minPad <= viewH) return viewH - natural;
  const next = snaps.find((s) => s >= max);
  return next === undefined ? basePad : basePad + (next - max);
}

/**
 * {@link fitForm} on a live ScrollView. Feed it the view's height and the y of
 * a zero-height marker placed LAST in the content (its natural end, read off
 * the layout so the padding this hook sets can never feed back into it); read
 * `paddingBottom`. While `frozen()` — a field is focused and the keyboard is
 * moving the view — the padding holds, so it never fights the field's reveal.
 */
export function useFormFit(o: { basePad: number; minPad: number; snaps: number[] | null; frozen: () => boolean }) {
  const [pad, setPad] = useState(o.basePad);
  const dims = useRef({ end: 0, view: 0 });
  function recompute() {
    // Frozen (a field has the keyboard): the padding may only GROW, to
    // `basePad` — a form that fit before the keyboard came padded to almost
    // nothing, and its last rows (Time, the note) then sat flush under the
    // pinned Add bar with no way to scroll them clear (S25 r12 LOG-2). Growing
    // the end never moves the offset, so it cannot fight the field's reveal.
    if (o.frozen()) {
      setPad((v) => (v < o.basePad ? o.basePad : v));
      return;
    }
    const next = fitForm({
      natural: dims.current.end,
      viewH: dims.current.view,
      snaps: o.snaps ?? [0],
      basePad: o.basePad,
      minPad: o.minPad,
    });
    setPad((v) => (Math.abs(next - v) > 0.5 ? next : v));
  }
  return {
    paddingBottom: pad,
    snaps: o.snaps,
    onEnd(y: number) {
      dims.current.end = y;
      recompute();
    },
    onViewHeight(h: number) {
      dims.current.view = h;
      recompute();
    },
  };
}
