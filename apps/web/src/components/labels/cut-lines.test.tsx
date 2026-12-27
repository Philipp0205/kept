/**
 * "Print cut lines": a dotted line around every cell of every page, used or not, over the labels
 * and moved with them; none unless chosen, and never on a roll or tape. The choice is each
 * stock's own, off until made, and remembered on this browser.
 */
import { customStockKey, labelStock, stockFromTemplate } from '@kept/shared';
import { act, screen } from '@testing-library/react';
import { encode } from 'uqr';
import { afterEach, describe, expect, it } from 'vitest';
import type { LabelCellContent } from '@/api/capture/types';
import { renderUI } from '@/test/render';
import { rememberedCutLines, resetCutLines, setCutLines, useCutLines } from './cut-lines';
import { canvasMeasure } from './fit';
import { LabelSheets } from './sheet';
import { autoDraft, cutLinesOf, draftOf, EMPTY_SHEET, sheetOfDraft } from './sheet-editor';

const ID = '0193a6f2-1c2d-7e3f-8a4b-5c6d7e8f9a0b';
const LABELS: LabelCellContent[] = Array.from({ length: 30 }, (_, i) => {
  const code = `B0X${String(i).padStart(3, '0')}`;
  return { code, url: `https://kept.example/l/${code}`, kind: 'thing', name: `Box ${i + 1}` };
});

afterEach(() => {
  localStorage.clear();
  resetCutLines();
});

const sheets = (stock = labelStock('a4_24_70x37'), cutLines?: boolean) =>
  renderUI(
    <LabelSheets
      stock={stock}
      labels={LABELS}
      startCell={1}
      encode={encode}
      measure={canvasMeasure}
      calibration={{ offsetX: 1.5, offsetY: 0, scaleX: 100, scaleY: 100 }}
      {...(cutLines === undefined ? {} : { cutLines })}
    />,
  );
const linesIn = (el: Element) => el.querySelectorAll('[data-slot="cut-line"]');

describe('LabelSheets with cut lines', () => {
  it('draws none unless asked', async () => {
    const { container } = await sheets();
    expect(linesIn(container)).toHaveLength(0);
  });

  it('goes around every cell of every page, on the labels, inside the calibrated content', async () => {
    const { container } = await sheets(undefined, true);
    const pages = container.querySelectorAll('[data-slot="sheet-content"]');
    expect(pages).toHaveLength(2);
    // 30 labels: the second page has 6, and its 24 lines all the same.
    for (const page of pages) expect(linesIn(page)).toHaveLength(24);
    const page = pages[0] as Element;
    const label = page.querySelector<HTMLElement>('[data-cell="5"]') as HTMLElement;
    expect([label.style.insetInlineStart, label.style.insetBlockStart]).toEqual(['70mm', '37.5mm']);
    // The same cell's edges: from its corner, 70 × 37 mm.
    expect(linesIn(page)[4]?.getAttribute('d')).toBe(
      'M70 37.5H140M70 74.5H140M70 37.5V74.5M140 37.5V74.5',
    );
    // Dotted, and in the page's own millimetres.
    const svg = linesIn(page)[4]?.closest('svg') as SVGElement;
    expect(svg.getAttribute('viewBox')).toBe('0 0 210 297');
    expect([svg.style.inlineSize, svg.style.blockSize]).toEqual(['210mm', '297mm']);
    expect(svg.getAttribute('stroke-dasharray')).toBe('0 1');
  });

  it('never draws them on a roll or tape', async () => {
    const roll = await sheets(labelStock('thermal_50x30'), true);
    expect(linesIn(roll.container)).toHaveLength(0);
    const tape = await sheets(labelStock('tape_12'), true);
    expect(linesIn(tape.container)).toHaveLength(0);
  });

  it('draws them around a template of one label on the page', async () => {
    const one = sheetOfDraft(autoDraft({ ...EMPTY_SHEET, name: 'Poster', cols: 1, rows: 1 }));
    if (!one) throw new Error('no sheet');
    const { container } = await sheets(stockFromTemplate(ID, one), true);
    expect(linesIn(container)).toHaveLength(LABELS.length);
  });
});

describe('the choice', () => {
  it('starts on for a sheet laid out from its columns and rows, off for any other', () => {
    const auto = autoDraft({ ...EMPTY_SHEET, cols: 3, rows: 8 });
    expect(cutLinesOf(null, auto)).toBe(true);
    expect(cutLinesOf(false, auto)).toBe(false);
    const own = { ...auto, cellW: 60 };
    expect(cutLinesOf(null, own)).toBe(false);
    expect(cutLinesOf(true, own)).toBe(true);
    const sheet = sheetOfDraft(auto);
    expect(sheet && cutLinesOf(null, draftOf(sheet))).toBe(true);
    // Built-in sheets, and templates made before there was a choice.
    expect(rememberedCutLines('a4_24_70x37')).toBe(false);
    expect(rememberedCutLines(customStockKey(ID))).toBe(false);
  });

  it("is each stock's own, and remembered on this browser", async () => {
    const key = customStockKey(ID);
    const Shown = () => <p>{useCutLines(key) ? 'on' : 'off'}</p>;
    await renderUI(<Shown />);
    expect(screen.getByText('off')).toBeTruthy();
    act(() => setCutLines(key, true));
    expect(screen.getByText('on')).toBeTruthy();
    // A new page on this browser.
    resetCutLines();
    expect(rememberedCutLines(key)).toBe(true);
    expect(rememberedCutLines('a4_24_70x37')).toBe(false);
    setCutLines(key, false);
    resetCutLines();
    expect(rememberedCutLines(key)).toBe(false);
  });
});
