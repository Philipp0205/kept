/**
 * A sheet template's form (#389): the page, columns and rows, the label's size, the gaps and the
 * four margins, in millimetres or inches by the person's Units setting. The figures say more than
 * a layout needs, so the form checks that they add up to the page as they are typed
 * (@kept/shared `sheetCheck`) and says by how much they don't, axis by axis; it never changes a
 * figure to make them fit. A maker's rounding, half a millimetre per axis, passes. The preview
 * beside it draws the page and its cells from the same figures, so a margin typed wrong shows as
 * cells off the page. A template, new or saved, can start from a common sheet's figures.
 *
 * A new template asks for the sheet size, the columns and the rows, and lays the labels out from
 * them (@kept/shared `autoLayoutSheet`); every other figure is under Advanced. A figure changed
 * there makes the sheet the person's own, and from then on figures are kept as typed while
 * Advanced is open. A saved template or a preset with figures of its own opens Advanced, so none
 * is hidden or worked out again unasked.
 */
import {
  ADD_UP_TOLERANCE,
  autoLayoutSheet,
  contentForCell,
  labelSize,
  labelStock,
  SHEET_LIMITS,
  SHEET_PRESETS,
  type SheetTemplate,
  sheetCheck,
  sheetFromStock,
} from '@kept/shared';
import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { type FormEvent, useState } from 'react';
import { AiDisclosure } from '@/components/ai/disclosure';
import { Notice } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Select, SelectItem } from '@/components/ui/select';
import { TextField } from '@/components/ui/text-field';
import { useFormat } from '@/lib/format';
import { useLengths } from '@/lib/units';
import { CUT_LINE_INK, cutLinePath } from './cut-lines';
import { FigureField, showFigure } from './number-input';
import { CutLinesChoice, useStockText } from './stock-picker';

/** The form's figures: a number, null where nothing is typed, NaN where it didn't read. */
export type SheetDraft = {
  name: string;
  pageW: number | null;
  pageH: number | null;
  cols: number | null;
  rows: number | null;
  cellW: number | null;
  cellH: number | null;
  gapX: number | null;
  gapY: number | null;
  top: number | null;
  bottom: number | null;
  left: number | null; // logical-css-ignore: the paper's own sides
  right: number | null; // logical-css-ignore: the paper's own sides
};

export const draftOf = (t: SheetTemplate): SheetDraft => ({
  name: t.name,
  pageW: t.page.w,
  pageH: t.page.h,
  cols: t.cols,
  rows: t.rows,
  cellW: t.cell.w,
  cellH: t.cell.h,
  gapX: t.gap.x,
  gapY: t.gap.y,
  top: t.margin.top,
  bottom: t.margin.bottom,
  left: t.margin.left, // logical-css-ignore: the paper's own sides
  right: t.margin.right, // logical-css-ignore: the paper's own sides
});

/** An empty A4 sheet: the page's size, nothing else yet. */
export const EMPTY_SHEET: SheetDraft = {
  name: '',
  pageW: 210,
  pageH: 297,
  cols: null,
  rows: null,
  cellW: null,
  cellH: null,
  gapX: 0,
  gapY: 0,
  top: null,
  bottom: null,
  left: null, // logical-css-ignore: the paper's own sides
  right: null, // logical-css-ignore: the paper's own sides
};

const num = (v: number | null): v is number => v !== null && Number.isFinite(v);

/** The draft as a template, once every figure is a number. */
export function sheetOfDraft(d: SheetDraft): SheetTemplate | null {
  const all = [
    d.pageW,
    d.pageH,
    d.cols,
    d.rows,
    d.cellW,
    d.cellH,
    d.gapX,
    d.gapY,
    d.top,
    d.bottom,
    d.left,
    d.right,
  ];
  if (!all.every(num)) return null;
  const [pageW, pageH, cols, rows, cellW, cellH, gapX, gapY, top, bottom, left, right] =
    all as number[];
  return {
    name: d.name.trim(),
    page: { w: pageW as number, h: pageH as number },
    cols: cols as number,
    rows: rows as number,
    cell: { w: cellW as number, h: cellH as number },
    gap: { x: gapX as number, y: gapY as number },
    margin: {
      top: top as number,
      bottom: bottom as number,
      left: left as number, // logical-css-ignore: the paper's own sides
      right: right as number, // logical-css-ignore: the paper's own sides
    },
  };
}

/** The draft laid out from its page, columns and rows; no label figures until those are there. */
export function autoDraft(d: SheetDraft): SheetDraft {
  const { pageW, pageH, cols, rows } = d;
  const layout =
    num(pageW) && num(pageH) && num(cols) && num(rows)
      ? autoLayoutSheet({ page: { w: pageW, h: pageH }, cols, rows })
      : null;
  if (layout) return draftOf({ ...layout, name: d.name });
  return {
    ...d,
    cellW: null,
    cellH: null,
    gapX: 0,
    gapY: 0,
    top: null,
    bottom: null,
    left: null, // logical-css-ignore: the paper's own sides
    right: null, // logical-css-ignore: the paper's own sides
  };
}

/** Whether the draft's figures are the automatic layout's: read from them, not remembered. */
export function isAutoDraft(d: SheetDraft): boolean {
  const auto = autoDraft(d);
  return (Object.keys(auto) as (keyof SheetDraft)[]).every((key) => Object.is(auto[key], d[key]));
}

/** "Print cut lines" as chosen; before that, on where the sheet is laid out to be cut by hand. */
export const cutLinesOf = (chosen: boolean | null, d: SheetDraft): boolean =>
  chosen ?? isAutoDraft(d);

/** The built-in Letter sheet, offered after the A4 presets. */
const LETTER = labelStock('letter_30_67x25');

/** The papers the sheet size offers: the built-in sheets'. */
const PAGES = {
  a4: { w: EMPTY_SHEET.pageW, h: EMPTY_SHEET.pageH },
  letter: LETTER.page,
};
type PageId = keyof typeof PAGES;

/** What the form can start from: each entry's title and figures. */
function useStarters(): { id: string; title: string; name: string; sheet: SheetTemplate }[] {
  const { t } = useLingui();
  const fmt = useFormat();
  const { system, imperial } = useLengths();
  const stockText = useStockText();
  // Not `labelSize` in millimetres: whole ones would show 37.1 as 37.
  const side = (mm: number) => fmt.num(imperial ? labelSize(mm, system) : mm);
  const presets = SHEET_PRESETS.map((p) => {
    const n = p.cols * p.rows;
    const count = plural(n, { one: '# label', other: '# labels' });
    const a = side(p.cell.w);
    const b = side(p.cell.h);
    const size = imperial ? t`${a} × ${b} in` : t`${a} × ${b} mm`;
    const title = t`A4, ${count}, ${size}`;
    return {
      id: p.key,
      title: p.eurobox ? [title, t`for 20 L Euroboxes`].join(fmt.sep) : title,
      name: p.eurobox ? t`20 L Euroboxes (A4, ${count})` : title,
      sheet: { ...p, name: '' },
    };
  });
  return [
    ...presets,
    {
      id: LETTER.key,
      title: stockText(LETTER).title,
      name: stockText(LETTER).title,
      sheet: sheetFromStock(LETTER, ''),
    },
  ];
}

/** Whether the draft still has a sheet's figures, whatever it is called. */
function hasFigures(d: SheetDraft, sheet: SheetTemplate) {
  return Object.entries(draftOf(sheet)).every(
    ([key, value]) => key === 'name' || d[key as keyof SheetDraft] === value,
  );
}

export function SheetEditor({
  initial,
  isNew,
  onSave,
  onCancel,
  saving,
  error,
  cutLines = null,
  onCutLines = () => {},
}: {
  initial: SheetDraft;
  isNew: boolean;
  /** "Print cut lines" as chosen; null until it is (`cutLinesOf`). */
  cutLines?: boolean | null;
  onCutLines?: (on: boolean) => void;
  onSave: (sheet: SheetTemplate) => void;
  onCancel: () => void;
  saving: boolean;
  /** What the server said, when it refused the save. */
  error: string | null;
}) {
  const { t } = useLingui();
  const fmt = useFormat();
  const { tag, imperial } = useLengths();
  const starters = useStarters();
  const [d, setD] = useState<SheetDraft>(initial);
  const [tried, setTried] = useState(false);
  const auto = isAutoDraft(d);
  const [advanced, setAdvanced] = useState(!auto);
  const lines = cutLinesOf(cutLines, d);
  // Read from the figures, not remembered: one changed by hand is no longer that sheet.
  const chosen = starters.find((s) => hasFigures(d, s.sheet))?.id ?? null;
  const set = (patch: Partial<SheetDraft>) => setD((prev) => ({ ...prev, ...patch }));
  const unit = imperial ? t`in` : t`mm`;
  const sheet = sheetOfDraft(d);
  const check = sheet ? sheetCheck(sheet) : null;
  const named = d.name.trim().length > 0;
  const length = (mm: number) => `${showFigure(mm, tag, 'mm', imperial)} ${unit}`;
  const area = (w: number, h: number) => `${showFigure(w, tag, 'mm', imperial)} × ${length(h)}`;

  // The page, columns and rows lay the sheet out again, unless figures of the person's own are
  // on show under Advanced. The same value again changes nothing: a field left as it was.
  const setGrid = (patch: Partial<SheetDraft>) =>
    setD((prev) => {
      const next = { ...prev, ...patch };
      const same = (Object.keys(patch) as (keyof SheetDraft)[]).every((k) => prev[k] === next[k]);
      if (same) return prev;
      return !advanced || isAutoDraft(prev) ? autoDraft(next) : next;
    });
  const pageId =
    (Object.keys(PAGES) as PageId[]).find(
      (id) => PAGES[id].w === d.pageW && PAGES[id].h === d.pageH,
    ) ?? 'other';
  const paper = (name: string, w: number | null, h: number | null) =>
    num(w) && num(h) ? [name, area(w, h)].join(fmt.sep) : name;
  const pages: { id: PageId | 'other'; title: string }[] = [
    { id: 'a4', title: paper(t`A4`, PAGES.a4.w, PAGES.a4.h) },
    { id: 'letter', title: paper(t`Letter`, PAGES.letter.w, PAGES.letter.h) },
    // Only for a sheet that has one, typed under Advanced.
    ...(pageId === 'other'
      ? [{ id: pageId, title: paper(t`Other size`, d.pageW, d.pageH) } as const]
      : []),
  ];
  const each = sheet && !check?.problems.includes('size') ? area(sheet.cell.w, sheet.cell.h) : null;
  const margin = sheet ? length(sheet.margin.top) : '';

  const missing = (v: number | null) =>
    tried && !num(v) ? (v === null ? t`Enter a figure.` : t`Enter a number.`) : undefined;
  const missingCount = (v: number | null) =>
    tried && v !== null && v < 1 ? t`Enter 1 or more.` : missing(v);
  const mm = (label: string, key: keyof SheetDraft, description?: string) => (
    <FigureField
      label={label}
      value={d[key] as number | null}
      onChange={(v) => set({ [key]: v })}
      unit={unit}
      error={missing(d[key] as number | null)}
      {...(description ? { description } : {})}
    />
  );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (sheet && check?.ok && named) onSave(sheet);
    // The figure to put right may be under Advanced.
    else if (!auto && !check?.ok) setAdvanced(true);
  };

  return (
    <form
      onSubmit={submit}
      className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,260px)] md:items-start"
    >
      <div className="grid min-w-0 gap-4">
        <TextField
          label={t`Name`}
          value={d.name}
          onChange={(name) => set({ name })}
          isRequired
          maxLength={80}
          errorMessage={tried && !named ? t`Give it a name.` : undefined}
          isInvalid={tried && !named}
        />
        <Select
          label={t`Start from`}
          description={t`A common sheet's figures, to adjust to yours.`}
          items={starters}
          placeholder={isNew && pageId === 'a4' ? t`An empty A4 sheet` : t`Choose a preset`}
          selectedKey={chosen}
          onSelectionChange={(key) => {
            const starter = starters.find((s) => s.id === key);
            if (!starter) return;
            // A name a preset filled in follows the next preset; a typed one stays.
            const filled = !d.name.trim() || starters.some((s) => s.name === d.name);
            const name = filled ? starter.name : d.name;
            setD(draftOf({ ...starter.sheet, name }));
            setAdvanced(true);
          }}
        >
          {(item) => (
            <SelectItem id={item.id} textValue={item.title}>
              {item.title}
            </SelectItem>
          )}
        </Select>
        <Select
          label={t`Sheet size`}
          items={pages}
          selectedKey={pageId}
          onSelectionChange={(key) => {
            if (key !== 'a4' && key !== 'letter') return;
            setGrid({ pageW: PAGES[key].w, pageH: PAGES[key].h });
          }}
        >
          {(item) => (
            <SelectItem id={item.id} textValue={item.title}>
              {item.title}
            </SelectItem>
          )}
        </Select>
        <div className="grid grid-cols-2 gap-3">
          <FigureField
            label={t`Columns`}
            kind="count"
            value={d.cols}
            onChange={(cols) => setGrid({ cols })}
            error={missingCount(d.cols)}
          />
          <FigureField
            label={t`Rows`}
            kind="count"
            value={d.rows}
            onChange={(rows) => setGrid({ rows })}
            error={missingCount(d.rows)}
          />
        </div>
        {each ? (
          <p className="m-0 text-small text-ink-2" data-slot="each-label">
            {auto ? (
              <Trans>
                Each label: {each}, {margin} margin
              </Trans>
            ) : chosen !== null ? (
              <Trans>Each label: {each}, from the preset</Trans>
            ) : (
              <Trans>Each label: {each}, from your own figures</Trans>
            )}
          </p>
        ) : null}
        {!auto ? (
          <Button
            size="small"
            variant="secondary"
            className="justify-self-start"
            onPress={() => setD(autoDraft)}
          >
            <Trans>Lay out automatically</Trans>
          </Button>
        ) : null}
        <CutLinesChoice isSelected={lines} onChange={onCutLines} />
        <AiDisclosure
          title={<Trans>Advanced</Trans>}
          isExpanded={advanced}
          onExpandedChange={setAdvanced}
        >
          <div className="grid gap-4 pt-2">
            <fieldset className="m-0 grid gap-3 border-0 p-0">
              <legend className="eyebrow mb-1">
                <Trans>Page</Trans>
              </legend>
              <div className="grid grid-cols-2 gap-3">
                {mm(t`Page width`, 'pageW')}
                {mm(t`Page height`, 'pageH')}
              </div>
            </fieldset>
            <fieldset className="m-0 grid gap-3 border-0 p-0">
              <legend className="eyebrow mb-1">
                <Trans>Labels</Trans>
              </legend>
              <div className="grid grid-cols-2 gap-3">
                {mm(t`Label width`, 'cellW')}
                {mm(t`Label height`, 'cellH')}
                {mm(t`Gap across`, 'gapX', t`Between two labels side by side.`)}
                {mm(t`Gap down`, 'gapY', t`Between a label and the one below.`)}
              </div>
            </fieldset>
            <fieldset className="m-0 grid gap-3 border-0 p-0">
              <legend className="eyebrow mb-1">
                <Trans>Margins</Trans>
              </legend>
              <div className="grid grid-cols-2 gap-3">
                {mm(t`Top margin`, 'top')}
                {mm(t`Bottom margin`, 'bottom')}
                {mm(t`Left margin`, 'left')}
                {mm(t`Right margin`, 'right')}
              </div>
              <p className="m-0 text-small text-ink-2">
                <Trans>
                  Left and right are the paper's own sides, whatever the language: hold the sheet as
                  it goes into the printer.
                </Trans>
              </p>
            </fieldset>
          </div>
        </AiDisclosure>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {tried && sheet && !check?.ok ? (
          // Beside Save too: on a phone the check sits below the form.
          <Notice tone="warn">
            {auto ? (
              <Trans>The labels don't fit the sheet. Choose fewer columns or rows.</Trans>
            ) : (
              <Trans>The figures don't add up to the page. Check the one that is off.</Trans>
            )}
          </Notice>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" isPending={saving}>
            <Trans>Save</Trans>
          </Button>
          <Button variant="secondary" onPress={onCancel}>
            <Trans>Cancel</Trans>
          </Button>
        </div>
      </div>
      <div className="grid min-w-0 content-start gap-3">
        <span className="eyebrow">
          <Trans>Preview</Trans>
        </span>
        {sheet ? <SheetPreview sheet={sheet} cutLines={lines} /> : null}
        <AddUp sheet={sheet} auto={auto} length={length} />
      </div>
    </form>
  );
}

/**
 * Whether the figures add up, axis by axis, in the person's units. An automatic layout always adds
 * up, so there it says instead why the labels can't be that many.
 */
function AddUp({
  sheet,
  auto,
  length,
}: {
  sheet: SheetTemplate | null;
  auto: boolean;
  length: (mm: number) => string;
}) {
  const { t } = useLingui();
  if (!sheet) {
    return (
      <p className="m-0 text-small text-ink-2" data-slot="add-up">
        {auto ? (
          <Trans>Enter the columns and rows to lay out the labels.</Trans>
        ) : (
          <Trans>Fill in every figure to check that they add up to the page.</Trans>
        )}
      </p>
    );
  }
  const check = sheetCheck(sheet);
  if (auto && !check.ok) {
    const least = length(SHEET_LIMITS.cell.min);
    return (
      <div data-slot="add-up">
        <Notice tone="warn" title={t`The labels don't fit the sheet`}>
          {check.problems.includes('size') ? (
            <span className="block">
              <Trans>A label is at least {least} wide and high.</Trans>
            </span>
          ) : null}
          {check.problems.includes('cells') ? (
            <span className="block">
              <Trans>A sheet holds at most 200 labels.</Trans>
            </span>
          ) : null}
          <span className="block">
            <Trans>Choose fewer columns or rows.</Trans>
          </span>
        </Notice>
      </div>
    );
  }
  const lines: string[] = [];
  if (check.problems.includes('size')) lines.push(t`A figure is out of range.`);
  if (check.problems.includes('cells')) lines.push(t`A sheet holds at most 200 labels.`);
  const axis = (gap: number, page: number, across: boolean) => {
    const sum = length(page - gap);
    const size = length(page);
    return across
      ? t`Across, the margins, labels and gaps come to ${sum}; the page is ${size} wide.`
      : t`Down, the margins, labels and gaps come to ${sum}; the page is ${size} high.`;
  };
  if (check.problems.includes('across')) lines.push(axis(check.across, sheet.page.w, true));
  if (check.problems.includes('down')) lines.push(axis(check.down, sheet.page.h, false));
  if (lines.length > 0) {
    return (
      <div data-slot="add-up">
        <Notice tone="warn" title={t`The figures don't add up`}>
          {lines.map((l) => (
            <span key={l} className="block">
              {l}
            </span>
          ))}
          <span className="block">
            <Trans>Check the figure that is off; Kept won't change one to make them fit.</Trans>
          </span>
        </Notice>
      </div>
    );
  }
  const exact = Math.abs(check.across) < 0.005 && Math.abs(check.down) < 0.005;
  const half = length(ADD_UP_TOLERANCE);
  const what = contentForCell(sheet.cell);
  return (
    <div className="grid gap-2" data-slot="add-up">
      <Notice tone="ok">
        {exact ? (
          <Trans>The figures add up to the page.</Trans>
        ) : (
          <Trans>The figures come within {half} of the page: a maker's rounding.</Trans>
        )}
      </Notice>
      <p className="m-0 text-small text-ink-2">
        {what === 'code' ? (
          <Trans>Labels this small print the short ID only: a QR code wouldn't scan.</Trans>
        ) : what === 'compact' ? (
          <Trans>Labels this size print the QR code and the short ID.</Trans>
        ) : (
          <Trans>Labels this size print the QR code, the short ID, the name and the place.</Trans>
        )}
      </p>
    </div>
  );
}

/** The page and its cells, drawn from the figures: what the print would lay out. */
export function SheetPreview({
  sheet,
  cutLines = false,
}: {
  sheet: SheetTemplate;
  /** The dotted lines the print would have, in place of the cells' own outline. */
  cutLines?: boolean;
}) {
  const { t } = useLingui();
  const { page, cols, rows, cell, gap, margin } = sheet;
  const right = margin.left + cols * cell.w + (cols - 1) * gap.x;
  const bottom = margin.top + rows * cell.h + (rows - 1) * gap.y;
  const w = Math.max(page.w, right);
  const h = Math.max(page.h, bottom);
  const over = right > page.w + ADD_UP_TOLERANCE || bottom > page.h + ADD_UP_TOLERANCE;
  const cells = cols * rows <= 400 ? Array.from({ length: cols * rows }, (_, i) => i) : [];
  return (
    <svg
      role="img"
      aria-label={t`Sheet preview`}
      viewBox={`-1 -1 ${w + 2} ${h + 2}`}
      className="w-full max-w-65 justify-self-center"
      data-slot="sheet-preview"
    >
      <rect
        x={0}
        y={0}
        width={page.w}
        height={page.h}
        fill="#FFFFFF"
        stroke="#8A8A8A"
        strokeWidth={0.6}
      />
      {cells.map((i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const box = {
          x: margin.left + col * (cell.w + gap.x),
          y: margin.top + row * (cell.h + gap.y),
          width: cell.w,
          height: cell.h,
        };
        const fill = over ? '#FDECEA' : '#EEF3FB';
        // Cells off the page keep their red outline: the figures come first.
        return cutLines && !over ? (
          <g key={i}>
            <rect {...box} fill={fill} />
            <path
              data-slot="cut-line"
              d={cutLinePath(box.x, box.y, box.width, box.height)}
              stroke={CUT_LINE_INK}
              strokeWidth={0.7}
              strokeDasharray="0 1.6"
              strokeLinecap="round"
            />
          </g>
        ) : (
          <rect
            key={i}
            {...box}
            rx={Math.min(1.5, cell.w / 10, cell.h / 10)}
            fill={fill}
            stroke={over ? '#B42318' : '#3B6BB5'}
            strokeWidth={0.35}
          />
        );
      })}
    </svg>
  );
}
