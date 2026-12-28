/**
 * A box tracked only as a box ("Cables"): nothing in it is a thing of its own, and its notes say
 * what is inside. Lists and the place tree then show those words where "0 things" would be.
 */
import { sep } from '@/lib/format';
import { markdownText } from '@/lib/markdown/plain';

/** More than one line ever shows; only this much of a long note is parsed for each row. */
const PREVIEW_SOURCE = 300;

/** The box's notes as one line, or null when its count should show: it holds tracked things, or
 * its notes say nothing (the phone's copy has no notes at all). */
export function boxNotesLine(contentCount: number, notes: string | null | undefined) {
  const source = contentCount === 0 ? notes?.trim() : '';
  if (!source) return null;
  return markdownText(source.slice(0, PREVIEW_SOURCE), sep()).replace(/\s+/g, ' ').trim() || null;
}
