/**
 * Whether a sheet prints its cut lines: a light grey dotted line around every label, to cut plain
 * paper by hand. Off unless chosen, so the built-in sheets and every template made before print as
 * they did; a template laid out from its columns and rows starts with them on (sheet-editor.tsx).
 * The choice is per stock, a built-in's key or a template's `custom_<id>`, and remembered on this
 * browser like "Print the place" (print-place.ts); nothing is stored with the template or a batch.
 * The tick box is `CutLinesChoice` (stock-picker.tsx).
 */
import { isCustomStockKey, isSheet, type LabelStock } from '@kept/shared';
import { useSyncExternalStore } from 'react';

const CUT_LINES_KEY = 'kept.labels.cutLines';
const listeners = new Set<() => void>();
const keyOf = (stockKey: string) => `${CUT_LINES_KEY}.${stockKey}`;

/** The lines' grey, on paper and in the editor's preview: light, but a printer still draws it. */
export const CUT_LINE_INK = '#B0B0B0';

const n = (mm: number) => Math.round(mm * 100) / 100;

/**
 * The four edges of a cell as an SVG path, in mm. Each edge is a line of its own, always drawn
 * across or down the page, so the dots of two labels that touch fall on each other: one line to
 * cut, not two. (A CSS outline won't do: browsers snap it to whole pixels, beside the edge.)
 */
export function cutLinePath(x: number, y: number, w: number, h: number): string {
  const [x1, y1, x2, y2] = [n(x), n(y), n(x + w), n(y + h)];
  return `M${x1} ${y1}H${x2}M${x1} ${y2}H${x2}M${x1} ${y1}V${y2}M${x2} ${y1}V${y2}`;
}

/** Picked on this page: followed even where storage can't keep it. */
const chosen = new Map<string, boolean>();

/** A stock's remembered choice; off when nothing (or nothing valid) is remembered. */
export function rememberedCutLines(stockKey: string): boolean {
  const here = chosen.get(stockKey);
  if (here !== undefined) return here;
  try {
    return localStorage.getItem(keyOf(stockKey)) === 'on';
  } catch {
    // Storage blocked: off.
    return false;
  }
}

export function setCutLines(stockKey: string, on: boolean): void {
  chosen.set(stockKey, on);
  try {
    localStorage.setItem(keyOf(stockKey), on ? 'on' : 'off');
  } catch {
    // Nothing to keep it in: this page still follows `chosen`.
  }
  for (const l of listeners) l();
}

/** A stock's choice, kept current while the page is open. */
export function useCutLines(stockKey: string): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => rememberedCutLines(stockKey),
    () => false,
  );
}

/** Paper to cut: a sheet, or a template of one large label. A roll or tape is cut already. */
export const takesCutLines = (stock: LabelStock): boolean =>
  isSheet(stock) || isCustomStockKey(stock.key);

/** Forgets the choices made on this page (tests). */
export function resetCutLines(): void {
  chosen.clear();
}
