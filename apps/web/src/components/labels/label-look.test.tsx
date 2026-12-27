/**
 * "What the label shows": the whole label by default; the QR alone, with the rest free for
 * handwriting; or nothing. The preview, the print sheet and the PNGs follow the choice, every cell
 * stays where the stock puts it, and the choice is remembered on this browser.
 */
import {
  cellsFor,
  hasQr,
  LABEL_STOCKS,
  type LabelStock,
  labelStock,
  SHEET_PRESETS,
  stockFromTemplate,
} from '@kept/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { encode } from 'uqr';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LabelCellContent } from '@/api/capture/types';
import { renderUI } from '@/test/render';
import { canvasMeasure } from './fit';
import { LabelCell } from './label-cell';
import { type LabelLook, resetLabelLook, setLabelLook } from './label-look';
import { LabelLookChoice } from './label-look-choice';
import { cellMetrics, mm } from './layout';
import { drawLabel, type LabelContext, labelPixelSize } from './png';
import { qrMatrix, qrPath } from './qr';
import { LabelSheets } from './sheet';
import { StartCellPicker } from './start-cell';

const LABEL: LabelCellContent = {
  code: '7KQ4MZ',
  url: 'https://kept.example/l/7KQ4MZ',
  kind: 'thing',
  name: 'Camping lantern',
  path: 'Garage › Shelf 2',
};
const LABELS: LabelCellContent[] = [
  LABEL,
  { code: 'B0X3AA', url: 'https://kept.example/l/B0X3AA', kind: 'thing', name: 'Box 3' },
  { code: 'BL4NK1', url: 'https://kept.example/l/BL4NK1', kind: 'blank' },
];

const eurobox = SHEET_PRESETS.find((p) => p.eurobox);
if (!eurobox) throw new Error('no Eurobox preset');
const EUROBOX = stockFromTemplate('eurobox', { ...eurobox, name: 'Eurobox' });
/** A sheet of cells too small for a QR: the short ID only. */
const CODE_ONLY: LabelStock = {
  ...labelStock('a4_65_38x21'),
  key: 'custom_small',
  cell: { w: 38.1, h: 10 },
  content: 'code',
};
const STOCKS = [...LABEL_STOCKS, EUROBOX, CODE_ONLY];

/** A part of the label, or the label itself (a `div`: a field's own label has the slot too). */
const slot = (name: string, root: ParentNode = document) =>
  root.querySelector<HTMLElement>(`${name === 'label' ? 'div' : ''}[data-slot="${name}"]`);
const qrD = (root: ParentNode = document) =>
  root.querySelector('[data-slot="label-qr"] path')?.getAttribute('d');

const cell = (stock: LabelStock, look?: LabelLook) => (
  <LabelCell
    label={LABEL}
    stock={stock}
    encode={encode}
    measure={canvasMeasure}
    {...(look ? { look } : {})}
  />
);
const choiceAndLabel = () =>
  renderUI(
    <>
      <LabelLookChoice />
      {cell(labelStock('a4_24_70x37'))}
    </>,
  );

afterEach(() => {
  localStorage.clear();
  resetLabelLook();
});

describe('What the label shows', () => {
  it('is everything by default: the QR, the code, the name and the place', async () => {
    await choiceAndLabel();
    expect(screen.getByRole('radio', { name: /^Everything/ })).toBeChecked();
    expect(qrD()).toBe(qrPath(qrMatrix(encode, LABEL.url)));
    expect(slot('label-code')?.textContent).toBe('7KQ‑4MZ');
    expect(slot('label-name')?.textContent).toBe('Camping lantern');
    expect(slot('label-place')?.textContent).toBe('Garage › Shelf 2');
  });

  it('"QR code and writing space" leaves the same QR, alone, and is remembered', async () => {
    const user = userEvent.setup();
    const { unmount } = await choiceAndLabel();
    const standard = slot('label-qr')?.outerHTML;
    await user.click(screen.getByRole('radio', { name: /^QR code and writing space/ }));
    expect(slot('label-qr')?.outerHTML).toBe(standard);
    expect(slot('label')?.children).toHaveLength(1);
    expect(slot('label')?.textContent).toBe('');
    expect(localStorage.getItem('kept.labels.look')).toBe('qr');

    // A new page on this browser: still the QR alone.
    unmount();
    resetLabelLook();
    await choiceAndLabel();
    expect(screen.getByRole('radio', { name: /^QR code and writing space/ })).toBeChecked();
    expect(slot('label-code')).toBeNull();
  });

  it('"Blank" leaves an empty white label', async () => {
    const user = userEvent.setup();
    await choiceAndLabel();
    await user.click(screen.getByRole('radio', { name: /^Blank/ }));
    expect(slot('label')).toBeEmptyDOMElement();
    expect(slot('label')).toHaveClass('bg-white');
    expect(localStorage.getItem('kept.labels.look')).toBe('blank');
  });

  it('something else remembered means the standard label', async () => {
    localStorage.setItem('kept.labels.look', 'sideways');
    await choiceAndLabel();
    expect(screen.getByRole('radio', { name: /^Everything/ })).toBeChecked();
    expect(slot('label-name')).not.toBeNull();
  });

  it('a label told what to show keeps to that, whatever is chosen', async () => {
    setLabelLook('blank');
    await renderUI(cell(labelStock('a4_24_70x37'), 'standard'));
    expect(slot('label-name')?.textContent).toBe('Camping lantern');
  });
});

describe('on every stock', () => {
  it.each(STOCKS.map((s) => [s.key, s] as const))(
    '%s: the QR alone (the code where it has none), or nothing',
    async (_key, stock) => {
      const { rerender } = await renderUI(cell(stock, 'qr'));
      const label = slot('label') as HTMLElement;
      const m = cellMetrics(stock);
      expect(label.style.padding).toBe(mm(m.pad));
      expect(label.children).toHaveLength(1);
      if (hasQr(stock)) {
        expect(slot('label-qr')?.getAttribute('width')).toBe(mm(m.qr));
        expect(label.textContent).toBe('');
      } else {
        expect(slot('label-qr')).toBeNull();
        expect(slot('label-code')?.style.fontSize).toBe(mm(m.code));
        expect(label.textContent).toBe('7KQ‑4MZ');
      }
      rerender(cell(stock, 'blank'));
      expect(slot('label')).toBeEmptyDOMElement();
    },
  );
});

describe('the print sheet', () => {
  const START = 3;
  const sheets = (stock: LabelStock) =>
    renderUI(
      <LabelSheets
        stock={stock}
        labels={LABELS}
        startCell={START}
        encode={encode}
        measure={canvasMeasure}
      />,
    );

  it.each([
    ['a4_24_70x37', labelStock('a4_24_70x37')],
    ['the Eurobox preset', EUROBOX],
  ] as const)('%s: every label keeps its cell, empty or with its QR only', async (_n, stock) => {
    for (const look of ['qr', 'blank'] as const) {
      setLabelLook(look);
      const { container, unmount } = await sheets(stock);
      const cells = [...container.querySelectorAll<HTMLElement>('[data-cell]')];
      expect(
        cells.map((c) => [
          c.dataset.cell,
          c.style.insetInlineStart,
          c.style.insetBlockStart,
          c.style.inlineSize,
          c.style.blockSize,
        ]),
      ).toEqual(
        cellsFor(stock, LABELS.length, START).cells.map((c) => [
          String(c.cell + 1),
          mm(c.x),
          mm(c.y),
          mm(stock.cell.w),
          mm(stock.cell.h),
        ]),
      );
      expect(container.textContent).toBe('');
      cells.forEach((c, i) => {
        if (look === 'blank') expect(slot('label', c)).toBeEmptyDOMElement();
        else {
          expect(slot('label', c)?.children).toHaveLength(1);
          expect(qrD(c)).toBe(qrPath(qrMatrix(encode, LABELS[i]?.url ?? '')));
        }
      });
      unmount();
    }
  });
});

describe('the caption under the sheet preview', () => {
  it.each([
    ['qr', labelStock('a4_24_70x37'), 'Each label: QR code only, the rest free for handwriting'],
    ['qr', CODE_ONLY, 'Each label: short ID only, the rest free for handwriting'],
    ['blank', labelStock('a4_24_70x37'), 'Each label: blank'],
  ] as const)('%s: says what prints', async (look, stock, caption) => {
    setLabelLook(look);
    await renderUI(
      <StartCellPicker
        stock={stock}
        value={1}
        onChange={() => {}}
        labels={LABELS}
        count={LABELS.length}
        encode={encode}
        measure={canvasMeasure}
      />,
    );
    expect(screen.getByText(caption)).toBeInTheDocument();
  });
});

describe('the PNG', () => {
  /** What `drawLabel` draws: each rectangle with its colour, and each text. */
  function drawn(stock: LabelStock, look?: LabelLook) {
    const rects: [string, number, number, number, number][] = [];
    const fillText = vi.fn();
    const ctx = {
      fillStyle: '',
      font: '',
      textAlign: 'start',
      textBaseline: 'top',
      direction: 'ltr',
      letterSpacing: '0px',
      fillRect(x: number, y: number, w: number, h: number) {
        rects.push([this.fillStyle, x, y, w, h]);
      },
      fillText,
      measureText: (text: string) => ({ width: text.length * 50 }),
    };
    drawLabel(
      ctx as unknown as LabelContext,
      stock,
      LABEL,
      qrMatrix(encode, LABEL.url),
      true,
      look,
    );
    return { rects, texts: fillText.mock.calls.map(([text]) => text) };
  }

  it.each(STOCKS.map((s) => [s.key, s] as const))('%s: follows the choice', (_key, stock) => {
    const { width, height } = labelPixelSize(stock);
    const standard = drawn(stock);
    expect(standard.texts).toContain('7KQ‑4MZ');
    expect(drawn(stock, 'blank')).toEqual({
      rects: [['#FFFFFF', 0, 0, width, height]],
      texts: [],
    });
    const qr = drawn(stock, 'qr');
    // The same ground and the same QR modules, in the same places.
    expect(qr.rects).toEqual(standard.rects);
    expect(qr.rects.length > 1).toBe(hasQr(stock));
    expect(qr.texts).toEqual(hasQr(stock) ? [] : ['7KQ‑4MZ']);
  });
});
