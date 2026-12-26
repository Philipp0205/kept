/**
 * Common A4 label sheets a sheet template can start from. The figures were measured from the
 * maker's own Word templates (Avery Zweckform,
 * https://www.avery-zweckform.com/sites/default/files/avery_importer/template/files/Avery_template_<code>.doc)
 * and are rounded to 0.1 mm.
 *
 * 3427 suits 20 L Euroboxes: a 400 × 300 mm box's short side is 300 mm wide and a 20 L box is about
 * 220 mm high, so a 105 × 74.2 mm label fits the short side's label area with room around it, and
 * at that size Kept prints the QR code, short ID, name and place.
 */

import type { SheetTemplate } from './label-templates.js';

export type SheetPreset = Omit<SheetTemplate, 'name'> & {
  readonly key: string;
  /** The maker's article numbers whose Word templates these figures come from (not shown as a logo). */
  readonly articles: readonly string[];
  /** Marks the preset meant for labels on 20 L Euroboxes (400 × 300 mm). */
  readonly eurobox?: true;
};

/** An A4 sheet with no gap down, its side margins equal and its top and bottom ones too. */
const a4 = (
  key: string,
  articles: readonly string[],
  [cols, rows]: [number, number],
  [w, h]: [number, number],
  gapX: number,
  side: number,
  end: number,
): SheetPreset => ({
  key,
  articles,
  page: { w: 210, h: 297 },
  cols,
  rows,
  cell: { w, h },
  gap: { x: gapX, y: 0 },
  margin: { top: end, bottom: end, left: side, right: side }, // logical-css-ignore: the paper's own sides
});

export const SHEET_PRESETS: readonly SheetPreset[] = Object.freeze([
  a4('a4_24_70x37', ['3474', '6173'], [3, 8], [70, 37.1], 0, 0, 0.1),
  a4('a4_24_70x36', ['3475', '6122'], [3, 8], [70, 36], 0, 0, 4.5),
  a4('a4_24_70x35', ['3422'], [3, 8], [70, 35], 0, 0, 8.5),
  a4('a4_24_70x33_8', ['3664'], [3, 8], [70, 33.8], 0, 0, 13.3),
  a4('a4_21_70x42_4', ['3652'], [3, 7], [70, 42.4], 0, 0, 0.1),
  a4('a4_21_63x38', ['L7160'], [3, 7], [63.5, 38.1], 2.5, 7.2, 15.2),
  a4('a4_14_99x38', ['L7163'], [2, 7], [99.1, 38.1], 2.5, 4.65, 15.2),
  a4('a4_65_38x21', ['3666', '6121'], [5, 13], [38.1, 21.2], 0, 9.75, 10.7),
  a4('a4_16_105x37', ['3484'], [2, 8], [105, 37.1], 0, 0, 0.1),
  a4('a4_12_105x48', ['3424'], [2, 6], [105, 48], 0, 0, 4.5),
  a4('a4_10_105x57', ['3425'], [2, 5], [105, 57], 0, 0, 6),
  { ...a4('a4_8_105x74', ['3427'], [2, 4], [105, 74.2], 0, 0, 0.1), eurobox: true },
]);
