/**
 * The sheet template's form (#389): it checks that the figures add up to the page as they are
 * typed and says by how much they don't, never changing a figure; it saves only what adds up.
 * And the figures' fields read and show millimetres or inches, an offset with its sign.
 */
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderUI } from '@/test/render';
import { readFigure, showFigure } from './number-input';
import { draftOf, EMPTY_SHEET, SheetEditor, sheetOfDraft } from './sheet-editor';

// A made-up A4 layout of 4 × 12 labels that adds up (not a maker's template).
const SHEET = {
  name: 'Hall cupboard sheet',
  page: { w: 210, h: 297 },
  cols: 4,
  rows: 12,
  cell: { w: 45.7, h: 21.2 },
  gap: { x: 2.5, y: 0 },
  margin: { top: 21.3, bottom: 21.3, left: 9.85, right: 9.85 }, // logical-css-ignore: the paper's own sides
};

describe('SheetEditor', () => {
  it('says the figures add up, and saves them as typed', async () => {
    const onSave = vi.fn();
    const { user } = await renderUI(
      <SheetEditor
        initial={draftOf(SHEET)}
        isNew={false}
        onSave={onSave}
        onCancel={() => {}}
        saving={false}
        error={null}
      />,
    );
    expect(screen.getByText('The figures add up to the page.')).toBeTruthy();
    expect(screen.getByText('Labels this size print the QR code and the short ID.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith(SHEET);
  });

  it('shows the mismatch on the axis that is off, and saves nothing', async () => {
    const onSave = vi.fn();
    const { user } = await renderUI(
      <SheetEditor
        initial={draftOf({ ...SHEET, margin: { ...SHEET.margin, right: 11.85 } })} // logical-css-ignore: the paper's own sides
        isNew={false}
        onSave={onSave}
        onCancel={() => {}}
        saving={false}
        error={null}
      />,
    );
    expect(screen.getByText("The figures don't add up")).toBeTruthy();
    expect(
      screen.getByText(
        'Across, the margins, labels and gaps come to 212 mm; the page is 210 mm wide.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/^Down, /)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).not.toHaveBeenCalled();
    // The right margin is still what was typed: nothing was changed to make it fit.
    expect((screen.getByRole('textbox', { name: 'Right margin' }) as HTMLInputElement).value).toBe(
      '11.85',
    );
  });

  it("passes a maker's rounding, and says so", async () => {
    await renderUI(
      <SheetEditor
        initial={draftOf({ ...SHEET, margin: { ...SHEET.margin, top: 21.5, bottom: 21.5 } })}
        isNew={false}
        onSave={() => {}}
        onCancel={() => {}}
        saving={false}
        error={null}
      />,
    );
    expect(
      screen.getByText("The figures come within 0.5 mm of the page: a maker's rounding."),
    ).toBeTruthy();
  });

  it('a 10 mm high label prints the short ID only', async () => {
    await renderUI(
      <SheetEditor
        initial={draftOf({
          ...SHEET,
          cols: 7,
          rows: 27,
          cell: { w: 25.4, h: 10 },
          margin: { top: 13.5, bottom: 13.5, left: 8.35, right: 8.35 }, // logical-css-ignore: the paper's own sides
        })}
        isNew={false}
        onSave={() => {}}
        onCancel={() => {}}
        saving={false}
        error={null}
      />,
    );
    expect(
      screen.getByText("Labels this small print the short ID only: a QR code wouldn't scan."),
    ).toBeTruthy();
  });

  it('waits for every figure before checking', () => {
    expect(sheetOfDraft({ ...draftOf(SHEET), cols: null })).toBeNull();
    expect(sheetOfDraft({ ...draftOf(SHEET), gapX: Number.NaN })).toBeNull();
    expect(sheetOfDraft(draftOf(SHEET))).toEqual(SHEET);
  });
});

describe('SheetEditor: starting from a preset', () => {
  const EUROBOX = 'A4, 8 labels, 105 × 74.2 mm, for 20 L Euroboxes';
  // The Name is shorter than the picker's title, to fit a phone.
  const EUROBOX_NAME = '20 L Euroboxes (A4, 8 labels)';

  const open = async (isNew: boolean, initial = EMPTY_SHEET) => {
    const onSave = vi.fn();
    const view = await renderUI(
      <SheetEditor
        initial={initial}
        isNew={isNew}
        onSave={onSave}
        onCancel={() => {}}
        saving={false}
        error={null}
      />,
    );
    const choose = async (option: string) => {
      await view.user.click(screen.getByRole('button', { name: /Start from/ }));
      await view.user.click(screen.getByRole('option', { name: option }));
    };
    return { ...view, onSave, choose };
  };
  const field = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;
  const picker = () => screen.getByRole('button', { name: /Start from/ });

  it('puts "Start from" after Name and before Sheet size, Columns and Rows', async () => {
    for (const [isNew, initial] of [
      [true, EMPTY_SHEET],
      [false, draftOf(SHEET)],
    ] as const) {
      const { unmount } = await open(isNew, initial);
      const follows = (a: HTMLElement, b: HTMLElement) =>
        Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      const start = picker();
      expect(follows(field('Name'), start)).toBe(true);
      expect(follows(start, screen.getByRole('button', { name: /Sheet size/ }))).toBe(true);
      expect(follows(start, field('Columns'))).toBe(true);
      expect(follows(start, field('Rows'))).toBe(true);
      unmount();
    }
  });

  it('fills every figure, and the name when it is empty', async () => {
    const { user, onSave, choose } = await open(true);
    await choose(EUROBOX);
    expect(field('Columns').value).toBe('2');
    expect(field('Rows').value).toBe('4');
    expect(field('Label width').value).toBe('105');
    expect(field('Label height').value).toBe('74.2');
    expect(field('Top margin').value).toBe('0.1');
    expect(field('Bottom margin').value).toBe('0.1');
    expect(field('Left margin').value).toBe('0');
    expect(field('Right margin').value).toBe('0');
    expect(field('Name').value).toBe(EUROBOX_NAME);
    expect(picker().textContent).toContain(EUROBOX);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith({
      name: EUROBOX_NAME,
      page: { w: 210, h: 297 },
      cols: 2,
      rows: 4,
      cell: { w: 105, h: 74.2 },
      gap: { x: 0, y: 0 },
      margin: { top: 0.1, bottom: 0.1, left: 0, right: 0 }, // logical-css-ignore: the paper's own sides
    });
  });

  it('keeps a typed name', async () => {
    const { user, choose } = await open(true);
    await user.type(field('Name'), 'Loft boxes');
    await choose(EUROBOX);
    expect(field('Name').value).toBe('Loft boxes');
  });

  it('a name a preset filled in follows the next preset', async () => {
    const { choose } = await open(true);
    await choose(EUROBOX);
    await choose('A4, 24 labels, 70 × 36 mm');
    expect(field('Name').value).toBe('A4, 24 labels, 70 × 36 mm');
    expect(field('Label height').value).toBe('36');
  });

  it('keeps a figure changed afterwards, and shows no preset as chosen', async () => {
    const { user, choose } = await open(true);
    await choose(EUROBOX);
    const each = () => document.querySelector('[data-slot="each-label"]')?.textContent ?? '';
    expect(each()).toContain('from the preset');
    await user.clear(field('Top margin'));
    await user.type(field('Top margin'), '1');
    await user.tab();
    expect(each()).toContain('from your own figures');
    expect(field('Top margin').value).toBe('1');
    expect(field('Bottom margin').value).toBe('0.1');
    expect(field('Label height').value).toBe('74.2');
    expect(picker().textContent).toContain('An empty A4 sheet');
  });

  it('offers the Letter sheet too', async () => {
    const { choose } = await open(true);
    await choose('Letter sheet, 30 labels');
    expect(field('Page width').value).toBe('215.9');
    expect(field('Rows').value).toBe('10');
  });

  it('is there when editing, and switches a saved sheet to a preset', async () => {
    const { choose } = await open(false, draftOf(SHEET));
    expect(picker().textContent).toContain('Choose a preset');
    await choose(EUROBOX);
    expect(field('Columns').value).toBe('2');
    expect(field('Name').value).toBe('Hall cupboard sheet');
  });
});

describe('SheetEditor: laid out from the sheet size, columns and rows', () => {
  const open = async (props: Partial<Parameters<typeof SheetEditor>[0]> = {}) => {
    const onSave = vi.fn();
    const view = await renderUI(
      <SheetEditor
        initial={EMPTY_SHEET}
        isNew
        onSave={onSave}
        onCancel={() => {}}
        saving={false}
        error={null}
        {...props}
      />,
    );
    const fill = async (name: string, value: string) => {
      await view.user.clear(field(name));
      await view.user.type(field(name), `${value}{Tab}`);
    };
    return { ...view, onSave, fill };
  };
  const field = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;
  const each = () => document.querySelector('[data-slot="each-label"]')?.textContent;
  const advanced = () => screen.getByRole('button', { name: 'Advanced' });
  const cells = () => document.querySelectorAll('[data-slot="sheet-preview"] rect').length - 1;
  const cutLines = () => document.querySelectorAll('[data-slot="cut-line"]').length;

  it('asks a new template for those alone; the other figures wait under Advanced', async () => {
    const { user } = await open();
    expect(screen.getByRole('button', { name: /Sheet size/ }).textContent).toContain('A4');
    expect(field('Columns').value).toBe('');
    expect(field('Rows').value).toBe('');
    for (const name of ['Page width', 'Label width', 'Gap down', 'Top margin']) {
      expect(screen.queryByRole('textbox', { name })).toBeNull();
    }
    expect(advanced()).toHaveAttribute('aria-expanded', 'false');
    // By keyboard, as by a press.
    advanced().focus();
    await user.keyboard('{Enter}');
    for (const name of ['Page width', 'Page height', 'Label width', 'Label height']) {
      expect(field(name)).toBeVisible();
    }
    for (const name of ['Gap across', 'Gap down', 'Top margin', 'Bottom margin']) {
      expect(field(name)).toBeVisible();
    }
    expect(field('Left margin')).toBeVisible();
    expect(field('Right margin')).toBeVisible();
  });

  it('works out the labels, draws them with their cut lines, and saves figures that add up', async () => {
    const { user, onSave, fill } = await open();
    await fill('Name', 'Plain paper');
    await fill('Columns', '3');
    await fill('Rows', '8');
    expect(each()).toBe('Each label: 66.7 × 35.9 mm, 5 mm margin');
    expect(screen.getByText('The figures add up to the page.')).toBeTruthy();
    expect(cells()).toBe(24);
    expect(screen.getByRole('checkbox', { name: /Print cut lines/ })).toBeChecked();
    expect(cutLines()).toBe(24);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith({
      name: 'Plain paper',
      page: { w: 210, h: 297 },
      cols: 3,
      rows: 8,
      cell: { w: 66.7, h: 35.9 },
      gap: { x: 0, y: 0 },
      margin: { top: 5, bottom: 4.8, left: 5, right: 4.9 }, // logical-css-ignore: the paper's own sides
    });
  });

  it('lays the labels out again for another sheet size or count', async () => {
    const { user, fill } = await open();
    await fill('Columns', '3');
    await fill('Rows', '10');
    await user.click(screen.getByRole('button', { name: /Sheet size/ }));
    await user.click(screen.getByRole('option', { name: /^Letter/ }));
    expect(each()).toBe('Each label: 68.6 × 26.9 mm, 5 mm margin');
    await fill('Rows', '5');
    expect(each()).toBe('Each label: 68.6 × 53.9 mm, 5 mm margin');
    expect(cells()).toBe(15);
  });

  it('says why labels too many or too small cannot be, and saves nothing', async () => {
    const { user, onSave, fill } = await open();
    await fill('Name', 'Too many');
    await fill('Columns', '10');
    await fill('Rows', '21');
    expect(screen.getByText("The labels don't fit the sheet")).toBeTruthy();
    expect(screen.getByText('A sheet holds at most 200 labels.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await fill('Columns', '45');
    await fill('Rows', '1');
    expect(screen.getByText('A label is at least 5 mm wide and high.')).toBeTruthy();
    expect(each()).toBeUndefined();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await fill('Columns', '0');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Enter 1 or more.')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('keeps figures typed under Advanced as typed, until asked to lay the sheet out', async () => {
    const { user, fill } = await open();
    await fill('Columns', '3');
    await fill('Rows', '8');
    await user.click(advanced());
    await fill('Label height', '30');
    expect(each()).toBe('Each label: 66.7 × 30 mm, from your own figures');
    expect(field('Bottom margin').value).toBe('4.8');
    await fill('Rows', '9');
    expect(field('Label height').value).toBe('30');
    expect(screen.getByText("The figures don't add up")).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Lay out automatically' }));
    expect(field('Label height').value).toBe('31.9');
    expect(each()).toBe('Each label: 66.7 × 31.9 mm, 5 mm margin');
  });

  it('opens a saved sheet of its own figures on them, and saves them unchanged', async () => {
    const { user, onSave } = await open({ initial: draftOf(SHEET), isNew: false, cutLines: false });
    expect(advanced()).toHaveAttribute('aria-expanded', 'true');
    expect(field('Label width').value).toBe('45.7');
    expect(field('Top margin').value).toBe('21.3');
    expect(cutLines()).toBe(0);
    // Closing Advanced and leaving a field as it was change nothing either.
    await user.click(advanced());
    await user.clear(field('Columns'));
    await user.type(field('Columns'), '4{Tab}');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith(SHEET);
  });

  it('opens a saved sheet laid out this way with Advanced closed', async () => {
    const saved = {
      ...SHEET,
      cols: 3,
      rows: 8,
      cell: { w: 66.7, h: 35.9 },
      gap: { x: 0, y: 0 },
      margin: { top: 5, bottom: 4.8, left: 5, right: 4.9 }, // logical-css-ignore: the paper's own sides
    };
    const { user, onSave } = await open({ initial: draftOf(saved), isNew: false, cutLines: false });
    expect(advanced()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('checkbox', { name: /Print cut lines/ })).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith(saved);
  });
});

describe('the figures fields', () => {
  it('read millimetres, or inches when the Units setting is imperial', () => {
    expect(readFigure('45,7', 'en', 'mm', false, false)).toBe(45.7);
    expect(readFigure('١٫٥', 'ar-u-nu-arab', 'mm', false, false)).toBe(1.5);
    expect(readFigure('1', 'en', 'mm', true, false)).toBe(25.4);
    expect(showFigure(25.4, 'en', 'mm', true)).toBe('1');
    expect(showFigure(21.2, 'en', 'mm', false)).toBe('21.2');
  });

  it('read an offset with its sign, and refuse one where none belongs', () => {
    expect(readFigure('-1.25', 'en', 'mm', false, true)).toBe(-1.25);
    expect(readFigure('−0.5', 'en', 'mm', false, true)).toBe(-0.5);
    expect(readFigure('-1', 'en', 'mm', false, false)).toBe(false);
    expect(readFigure('', 'en', 'mm', false, true)).toBeNull();
    expect(readFigure('-', 'en', 'mm', false, true)).toBe(false);
    expect(readFigure('2.5', 'en', 'count', false, false)).toBe(false);
  });
});
