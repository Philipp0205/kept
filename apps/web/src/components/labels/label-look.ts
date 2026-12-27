/**
 * What a label shows: everything the stock prints (the default), only its QR code with the rest
 * left white for handwriting, or nothing at all. On a stock with no QR (narrow tape, a sheet of
 * short IDs) the QR choice prints the short ID alone. The choice is the person's, remembered on
 * this browser like the QR's content and "Print the place" (qr.ts, print-place.ts), and every
 * label drawn on the page follows it: the builder's preview, the print sheet and the phone PNGs.
 * Nothing is stored with a batch. The cards are `LabelLookChoice` (label-look-choice.tsx).
 */
import { useSyncExternalStore } from 'react';

export type LabelLook = 'standard' | 'qr' | 'blank';

const LOOK_KEY = 'kept.labels.look';
const listeners = new Set<() => void>();

/** The remembered choice; the standard label when nothing (or nothing valid) is remembered. */
function remembered(): LabelLook {
  try {
    const look = localStorage.getItem(LOOK_KEY);
    return look === 'qr' || look === 'blank' ? look : 'standard';
  } catch {
    // Storage blocked: the standard label.
    return 'standard';
  }
}

/** Picked on this page: followed even where storage can't keep it. */
let chosen: LabelLook | null = null;
const current = (): LabelLook => chosen ?? remembered();

export function setLabelLook(look: LabelLook): void {
  chosen = look;
  try {
    localStorage.setItem(LOOK_KEY, look);
  } catch {
    // Nothing to keep it in: this page still follows `chosen`.
  }
  for (const l of listeners) l();
}

/** The choice, kept current across every label drawn on the page. */
export function useLabelLook(): LabelLook {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    current,
    () => 'standard',
  );
}

/** The choice now, outside React (the phone PNGs). */
export const currentLabelLook = current;

/** Forgets the choice made on this page (tests). */
export function resetLabelLook(): void {
  chosen = null;
}
