import { describe, expect, it } from 'vitest';
import { SHEET_PRESETS } from './label-sheet-presets.js';
import { contentForCell, sheetCheck } from './label-templates.js';

describe('SHEET_PRESETS', () => {
  it('has unique keys, in order', () => {
    const keys = SHEET_PRESETS.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toEqual([
      'a4_24_70x37',
      'a4_24_70x36',
      'a4_24_70x35',
      'a4_24_70x33_8',
      'a4_21_70x42_4',
      'a4_21_63x38',
      'a4_14_99x38',
      'a4_65_38x21',
      'a4_16_105x37',
      'a4_12_105x48',
      'a4_10_105x57',
      'a4_8_105x74',
    ]);
  });

  it.each(SHEET_PRESETS)('$key adds up to the page', (preset) => {
    expect(sheetCheck({ ...preset, name: preset.key }).problems).toEqual([]);
  });

  it('has one preset for 20 L Euroboxes', () => {
    const eurobox = SHEET_PRESETS.filter((p) => p.eurobox);
    expect(eurobox.map((p) => p.key)).toEqual(['a4_8_105x74']);
    expect(eurobox[0]?.cell).toEqual({ w: 105, h: 74.2 });
  });

  it.each(SHEET_PRESETS)('$key has labels big enough for a QR code', (preset) => {
    expect(contentForCell(preset.cell)).not.toBe('code');
  });
});
