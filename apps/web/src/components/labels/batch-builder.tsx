/**
 * The batch builder (D43, D137, D175): what is printing,
 * the stock, the start cell on a partly used sheet, then Print.
 *
 * What prints comes from where the person started: a selection of things, a place's own label,
 * "Label everything unprinted" in a place or location (its things, or its places), or a blank
 * sheet. The list is the server's
 * answer to a dry run (`dryRun`: no batch saved, no blank allocated; a place with no code gets
 * its own, the code it prints with), so it shows exactly what the batch
 * will hold, and says how many things were left out because their ID is still pending (they were
 * captured offline and haven't synced). Print makes the batch, then opens the print view, which
 * opens the print dialog.
 *
 * The preview is the printed label itself (start-cell.tsx, `LabelCell`), and names or places too
 * long for the chosen label even at the smallest type are listed before anything prints, each
 * with a link to rename it. When a batch still waiting for "Printed OK?" holds exactly these
 * labels, the builder offers to open it rather than make a duplicate.
 *
 * One press, one request: the create. The preview's dry run isn't asked again when the create
 * lands (the labels queries are refreshed, the preview left out), so a print is one dry run when
 * the builder opens and one create.
 *
 * Labels can be left out (label-choice.ts). The batch then lists the ticked things or places, and
 * a second dry run of just those looks for a sheet already made for them.
 *
 * "Print the place" (#695) leaves the place out of every label, for things that move around; the
 * choice is remembered on this browser (print-place.ts) and the print view follows it. It sits with
 * the QR's content and "What the label shows" behind one summary card (label-options.tsx).
 */
import { hasQr, isSheet, type LabelStock, labelStock } from '@kept/shared';
import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { captureApi, captureKeys, useLabelSummary } from '@/api/capture/queries';
import type {
  CreateLabelBatchBody,
  LabelBatchKind,
  LabelBatchNothingDetails,
  LabelBatchPreview,
  LabelCellContent,
  LabelExclusions,
} from '@/api/capture/types';
import { isApiError } from '@/api/client';
import type { LocationDetail } from '@/api/types';
import { PrinterIcon } from '@/components/icons';
import { IdChip } from '@/components/id-chip';
import { EmptyState, LoadingRows, Notice, useErrorText } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { TickBox } from '@/components/ui/tick-box';
import { isolate } from '@/lib/bidi';
import { useFormat } from '@/lib/format';
import { PHONE, useMediaQuery } from '@/lib/media';
import { setCutLines, takesCutLines, useCutLines } from './cut-lines';
import { labelsTooLong, useLabelMeasure } from './fit';
import { LabelCell } from './label-cell';
import { useLabelChoice, type WhichThings } from './label-choice';
import { useLabelLook } from './label-look';
import { LabelOptions } from './label-options';
import { cellMetrics, perPage } from './layout';
import { usePrintPlace } from './print-place';
import { useQrEncoder } from './qr';
import { blankSample, StartCellPicker } from './start-cell';
import {
  CutLinesChoice,
  DEFAULT_STOCK,
  rememberedStock,
  StockPicker,
  useStockText,
} from './stock-picker';
import { useLabelStocks } from './stocks';

/** Where the builder was opened from (the `/labels` search). */
export type BatchSource = {
  locationId: string;
  kind: LabelBatchKind;
  thingIds?: string[];
  placeIds?: string[];
  /** "Label everything unprinted", in a place's subtree or the whole location. */
  unprinted?: { placeId?: string };
  blankCount?: number;
};

/**
 * The server's 400 for a real batch with nothing left to label: what it left out, or null
 * when the error is something else.
 */
export function nothingToLabel(e: unknown): LabelExclusions | null {
  if (!isApiError(e) || e.code !== 'validation') return null;
  const x = (e.details as Partial<LabelBatchNothingDetails>).excluded;
  return x && typeof x.pending === 'number' && typeof x.other === 'number' ? x : null;
}

/** "Nothing here can be labelled now", and why, in counts. */
function NothingToLabel({ excluded }: { excluded: LabelExclusions }) {
  const { t } = useLingui();
  const { pending, other } = excluded;
  const lines = [
    ...(pending > 0
      ? [
          plural(pending, {
            one: '# is waiting to sync: its ID is still pending.',
            other: '# are waiting to sync: their IDs are still pending.',
          }),
        ]
      : []),
    ...(other > 0
      ? [
          plural(other, {
            one: "# can't be labelled here: it is in the trash or in another location.",
            other: "# can't be labelled here: they are in the trash or in another location.",
          }),
        ]
      : []),
  ];
  return (
    <Notice tone="warn" title={t`Nothing here can be labelled now`}>
      {lines.length ? (
        lines.map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ))
      ) : (
        <Trans>Everything listed has been printed since.</Trans>
      )}
    </Notice>
  );
}

/** A blank sheet at most (D172 caps unclaimed labels at 1,000 per location; a batch at 500). */
export const MAX_BLANK = 500;

/** The count a blank batch starts at: one sheet, or 10 on a roll. */
const defaultBlankCount = (s: LabelStock, max: number) =>
  Math.max(1, Math.min(max, isSheet(s) ? perPage(s) : 10));

/** Things or places a batch can list by id (the server's `MAX_LISTED`). */
const MAX_LISTED = 500;

export function BatchBuilder({
  source,
  location,
  onUnprintedKind,
}: {
  source: BatchSource;
  location: LocationDetail;
  /** "Label everything unprinted": switch between its things and its places. */
  onUnprintedKind?: (kind: 'things' | 'places') => void;
}) {
  const { t } = useLingui();
  const fmt = useFormat();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const errorText = useErrorText();
  const stockText = useStockText();
  const encode = useQrEncoder();
  const { measure } = useLabelMeasure();
  const own = useLabelStocks(location.ownerAccountId);
  const [stockKey, setStockKey] = useState(rememberedStock);
  // The remembered stock, unless it is a sheet template this account doesn't have (deleted, or
  // another account's): then the default.
  const stock = own.resolve(stockKey) ?? labelStock(DEFAULT_STOCK);
  const sheet = isSheet(stock);
  const cutLines = useCutLines(stock.key);
  const [start, setStart] = useState(1);
  const startCell = sheet ? Math.min(start, perPage(stock)) : 1;
  const [blankCount, setBlankCount] = useState(() => {
    const first = own.resolve(rememberedStock()) ?? labelStock(DEFAULT_STOCK);
    return Math.min(MAX_BLANK, source.blankCount ?? (isSheet(first) ? perPage(first) : 10));
  });
  const blank = source.kind === 'blank';
  const summary = useLabelSummary(location.id);
  const unclaimed = summary.data?.blankUnclaimed ?? 0;
  const maxBlank = Math.max(1, Math.min(MAX_BLANK, 1000 - unclaimed));

  const body: CreateLabelBatchBody = {
    locationId: location.id,
    kind: source.kind,
    ...(source.thingIds ? { thingIds: source.thingIds } : {}),
    ...(source.placeIds ? { placeIds: source.placeIds } : {}),
    ...(source.unprinted ? { unprinted: source.unprinted } : {}),
    ...(blank ? { blankCount } : {}),
    stock: stock.key,
    startCell,
  };
  const preview = useQuery({
    // The stock and start cell don't change what prints.
    queryKey: [...captureKeys.labels.all, 'preview', { ...body, stock: null, startCell: null }],
    queryFn: () => captureApi.previewLabelBatch(body),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const labels = preview.data?.labels ?? [];
  const choice = useLabelChoice({
    labels,
    locationId: location.id,
    things: source.kind === 'things',
    unprinted: !!source.unprinted,
  });
  const picked = choice.picked;
  const count = blank ? blankCount : picked.length;
  const pending = preview.data?.excluded.pending ?? 0;
  // Some left out: list the ticked ones, so exactly those print (a listed thing reprints too).
  // All ticked, the body is the preview's own.
  const some = picked.length < labels.length;
  const tooMany = some && picked.length > MAX_LISTED;
  const pickedIds = picked.flatMap((l) => (l.targetId ? [l.targetId] : []));
  const { thingIds: _things, placeIds: _places, unprinted: _unprinted, ...rest } = body;
  const printBody: CreateLabelBatchBody = some
    ? { ...rest, ...(source.kind === 'places' ? { placeIds: pickedIds } : { thingIds: pickedIds }) }
    : body;
  // The sheet already made must hold the ticked labels, so ask again for just those.
  const pickedPreview = useQuery({
    queryKey: [
      ...captureKeys.labels.all,
      'preview',
      { ...printBody, stock: null, startCell: null },
    ],
    queryFn: () => captureApi.previewLabelBatch(printBody),
    enabled: some && picked.length > 0 && !tooMany,
    retry: false,
  });

  const create = useMutation({
    mutationFn: () => captureApi.createLabelBatch(printBody),
    // The list changed under the preview (printed, trashed or pending since): show it as it is.
    onError: (e) => {
      if (nothingToLabel(e)) void preview.refetch();
    },
    onSuccess: async ({ batch }) => {
      qc.setQueryData(captureKeys.labels.batch(batch.id), batch);
      // Not the preview: it would post its dry run again for a builder that is closing.
      void qc.invalidateQueries({
        queryKey: captureKeys.labels.all,
        predicate: (q) => q.queryKey[1] !== 'preview',
      });
      await navigate({
        to: '/labels/$batchId',
        params: { batchId: batch.id },
        search: { print: 1 },
      });
    },
  });

  const nothingLeft = nothingToLabel(create.error);
  const place = usePrintPlace();
  // Names and places print only on the standard label (label-look.ts).
  const standard = useLabelLook() === 'standard';
  const tooLong = useMemo(
    () => (standard ? labelsTooLong(stock, picked, measure, place) : []),
    [standard, stock, picked, measure, place],
  );
  const already = (some ? pickedPreview.data : preview.data)?.unconfirmed ?? null;
  const first = picked[0];
  const maxListed = fmt.num(MAX_LISTED);
  const { title: stockTitle } = stockText(stock);
  const pendingText = plural(pending, {
    one: '# thing was left out: its ID is still pending.',
    other: '# things were left out: their IDs are still pending.',
  });

  const phone = useMediaQuery(PHONE);

  const head = (
    <>
      {source.unprinted && onUnprintedKind && source.kind !== 'blank' ? (
        <Segmented<'things' | 'places'>
          label={t`What to label`}
          value={source.kind}
          onChange={onUnprintedKind}
          options={[
            { id: 'things', label: t`Things` },
            { id: 'places', label: t`Places` },
          ]}
          description={
            source.kind === 'places'
              ? t`Every place in here with no printed label, the ones never labelled too: each gets its ID now.`
              : t`Every thing in here with no printed label.`
          }
        />
      ) : null}
      {blank ? (
        <BlankCount
          value={blankCount}
          onChange={setBlankCount}
          max={maxBlank}
          unclaimed={unclaimed}
          sheetCount={sheet ? perPage(stock) : undefined}
          startCell={startCell}
        />
      ) : (
        <section className="grid gap-2">
          <h2 className="eyebrow m-0">
            {plural(count, { one: 'Printing #', other: 'Printing #' })}
          </h2>
          {choice.offered ? (
            <Segmented<WhichThings>
              label={t`Which things`}
              value={choice.which}
              onChange={choice.choose}
              options={[
                { id: 'all', label: t`All` },
                { id: 'boxes', label: t`Boxes and loose things` },
              ]}
            />
          ) : null}
          {preview.isPending ? (
            <LoadingRows rows={2} />
          ) : labels.length === 0 && !preview.isError ? (
            <EmptyState icon={<PrinterIcon />} title={t`Nothing to print`}>
              {source.unprinted ? (
                <Trans>Everything here already has a printed label.</Trans>
              ) : (
                <Trans>None of these has an ID yet.</Trans>
              )}
            </EmptyState>
          ) : (
            <ul className="m-0 grid list-none gap-0 overflow-hidden rounded-[10px] border border-line bg-surface p-0 sm:grid-cols-2">
              {labels.map((l) => {
                const row = (
                  <>
                    {/* Not printed yet: the code quietly; amber is for a printed label. */}
                    <IdChip code={l.code} variant="quiet" />
                    <bdi className="min-w-0 text-small text-ink-2 [overflow-wrap:anywhere]">
                      {l.name ?? ''}
                    </bdi>
                  </>
                );
                return (
                  <li
                    key={l.code}
                    className="flex min-w-0 items-center gap-2.5 border-line px-3 py-2 not-first:border-t sm:nth-2:border-t-0 sm:even:border-s"
                  >
                    {choice.choosable ? (
                      <TickBox
                        isSelected={choice.isTicked(l)}
                        onChange={(on) => choice.tick(l, on)}
                        // The row keeps its own height: the padding is the box's, a 44 px target.
                        className="-my-2 flex-1"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">{row}</span>
                      </TickBox>
                    ) : (
                      row
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {pending > 0 ? (
        <Notice title={pendingText}>
          <Trans>
            They get their IDs when the phone that captured them syncs. Print them then, from "Print
            pending labels" on that phone.
          </Trans>
        </Notice>
      ) : null}
      {preview.isError ? <Notice tone="danger">{errorText(preview.error)}</Notice> : null}
      {already ? <AlreadyOnASheet batch={already} resolve={own.resolve} /> : null}

      <StockPicker
        value={stock.key}
        stocks={own.stocks}
        accountId={location.ownerAccountId}
        onChange={(key) => {
          const next = own.resolve(key) ?? labelStock(DEFAULT_STOCK);
          if (blank && blankCount === defaultBlankCount(stock, maxBlank)) {
            setBlankCount(defaultBlankCount(next, maxBlank));
          }
          setStockKey(key);
          setStart(1);
        }}
      />
      <LabelOptions
        qr={hasQr(stock)}
        // Only where this stock prints a place, and there are names to print it under.
        place={cellMetrics(stock).place && !blank && standard}
      />

      {tooLong.length > 0 ? <TooLong labels={tooLong} /> : null}
      {create.isError ? (
        nothingLeft ? (
          <NothingToLabel excluded={nothingLeft} />
        ) : (
          <Notice tone="danger">{errorText(create.error)}</Notice>
        )
      ) : null}
      {tooMany ? (
        <Notice tone="warn" title={t`To leave some out, tick at most ${maxListed}`}>
          <Trans>Or tick them all to print them together.</Trans>
        </Notice>
      ) : null}
    </>
  );

  const previewPane = (
    <>
      {sheet ? (
        <StartCellPicker
          stock={stock}
          value={startCell}
          onChange={setStart}
          labels={picked}
          count={count}
          encode={encode}
          measure={measure}
        />
      ) : (
        <>
          <span className="eyebrow">
            <Trans>Label preview</Trans>
          </span>
          <div className="justify-self-center overflow-hidden rounded-md border border-line shadow-[0_8px_24px_rgba(0,0,0,.1)]">
            <div
              // Printed size, zoomed to about 260 px wide.
              style={{ zoom: 260 / ((stock.cell.w * 96) / 25.4) }}
            >
              <div style={{ inlineSize: `${stock.cell.w}mm`, blockSize: `${stock.cell.h}mm` }}>
                {/* Nothing ticked: empty paper, not a sample that looks like a blank label. */}
                {some && !first ? null : (
                  <LabelCell
                    label={first ?? blankSample()}
                    stock={stock}
                    encode={encode}
                    measure={measure}
                  />
                )}
              </div>
            </div>
          </div>
          {blank ? (
            <p className="m-0 text-small text-ink-2">
              <Trans>Each blank label gets its own code when you print.</Trans>
            </p>
          ) : null}
        </>
      )}
    </>
  );

  const actions = (
    <div className="grid gap-2">
      {takesCutLines(stock) ? (
        <div className="sm:max-w-sm">
          <CutLinesChoice isSelected={cutLines} onChange={(on) => setCutLines(stock.key, on)} />
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          onPress={() => create.mutate()}
          isPending={create.isPending}
          isDisabled={
            count === 0 ||
            tooMany ||
            choice.waiting ||
            // The old list's ids, while the new one is on its way.
            (some && preview.isPlaceholderData) ||
            preview.isError ||
            preview.isPending ||
            own.isPending
          }
        >
          <PrinterIcon className="size-5" />
          {plural(count, { one: 'Print # label', other: 'Print # labels' })}
        </Button>
        <Link
          to="/labels"
          className="inline-flex min-h-11 items-center rounded-[10px] px-3 font-semibold text-ink underline-offset-2 outline-none hover:underline focus-visible:outline-2 focus-visible:outline-info"
        >
          <Trans>Back</Trans>
        </Link>
      </div>
      <p className="m-0 text-small text-ink-2">
        {sheet ? (
          <Trans>
            Opens the print dialog at {stockTitle}, scale 100%. Afterwards Kept asks "Printed OK?"
            and records the print date.
          </Trans>
        ) : (
          <Trans>
            Opens the print dialog: choose your label printer and this label size. Afterwards Kept
            asks "Printed OK?" and records the print date.
          </Trans>
        )}
      </p>
    </div>
  );

  // Desktop (and no matchMedia): the original two columns, the preview beside the left column.
  if (!phone) {
    return (
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,380px)] md:items-start md:gap-7">
        <div className="grid min-w-0 content-start gap-5">
          {head}
          {actions}
        </div>
        <div className="grid min-w-0 content-start gap-2">{previewPane}</div>
      </div>
    );
  }
  // Phone: one column. What prints, stock and options, then the preview, then cut lines and Print.
  return (
    <div className="grid gap-5">
      <div className="grid min-w-0 content-start gap-5">{head}</div>
      <div className="grid min-w-0 content-start gap-2">{previewPane}</div>
      {actions}
    </div>
  );
}

/** A batch still waiting for "Printed OK?" holds exactly these labels: open it instead. */
function AlreadyOnASheet({
  batch,
  resolve,
}: {
  batch: NonNullable<LabelBatchPreview['unconfirmed']>;
  resolve: (key: string) => LabelStock | null;
}) {
  const { t } = useLingui();
  const fmt = useFormat();
  const stockText = useStockText();
  const when = fmt.dateTime(batch.createdAt);
  const known = resolve(batch.stock);
  // A stock this build or account doesn't know: its key.
  const stock = known ? stockText(known).title : batch.stock;
  const title = t`These labels are already on a sheet that isn’t confirmed printed`;
  return (
    <section aria-label={title}>
      <Notice
        tone="warn"
        title={title}
        action={
          <Link to="/labels/$batchId" params={{ batchId: batch.id }} className={inlineLink}>
            <Trans>Open that sheet</Trans>
          </Link>
        }
      >
        <Trans>
          Made {when} on {stock}. Open it to print it or confirm it printed, or print a new sheet
          below.
        </Trans>
      </Notice>
    </section>
  );
}

const inlineLink =
  'shrink-0 font-semibold text-ink underline underline-offset-2 outline-none focus-visible:outline-2 focus-visible:outline-info';

/** Names or places too long for this label even at the smallest type: say so before printing. */
function TooLong({ labels }: { labels: readonly LabelCellContent[] }) {
  const { t } = useLingui();
  const title = plural(labels.length, {
    one: '# name is too long for this label',
    other: '# names are too long for this label',
  });
  return (
    <section aria-label={title}>
      <Notice tone="warn" title={title}>
        <span className="block">
          <Trans>Shorten them, or pick a bigger label. Printed as they are, they won't fit.</Trans>
        </span>
        <ul className="m-0 mt-1.5 grid list-none gap-1 p-0">
          {labels.map((l) => {
            const name = l.name ?? l.code;
            const rename = t`Rename ${isolate(name)}`;
            return (
              <li key={l.code} className="flex flex-wrap items-baseline gap-x-2">
                <bdi className="min-w-0 [overflow-wrap:anywhere]">{name}</bdi>
                {l.targetId && l.kind === 'thing' ? (
                  <Link
                    to="/t/$id"
                    params={{ id: l.targetId }}
                    aria-label={rename}
                    className={inlineLink}
                  >
                    <Trans>Rename</Trans>
                  </Link>
                ) : l.targetId && l.kind === 'place' ? (
                  <Link
                    to="/p/$id"
                    params={{ id: l.targetId }}
                    aria-label={rename}
                    className={inlineLink}
                  >
                    <Trans>Rename</Trans>
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Notice>
    </section>
  );
}

/** "How many blank labels": a stepper, never an OS number picker. */
function BlankCount({
  value,
  onChange,
  max,
  unclaimed,
  sheetCount,
  startCell,
}: {
  value: number;
  onChange: (n: number) => void;
  max: number;
  unclaimed: number;
  /** Labels on one sheet of this stock; undefined for a roll. */
  sheetCount?: number;
  startCell?: number;
}) {
  const { t } = useLingui();
  const fmt = useFormat();
  const remaining = (sheetCount ?? 0) - (startCell ?? 1) + 1;
  const remainingText = fmt.num(remaining);
  const sheetText = fmt.num(sheetCount ?? 0);
  const n = fmt.num(value);
  const left = fmt.num(unclaimed);
  const cap = fmt.num(1000);
  const set = (next: number) => onChange(Math.max(1, Math.min(max, next)));
  return (
    <section className="grid gap-2">
      <h2 className="eyebrow m-0">
        <Trans>Blank labels</Trans>
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="icon"
          aria-label={t`Fewer`}
          isDisabled={value <= 1}
          onPress={() => set(value - 1)}
        >
          −
        </Button>
        <output
          aria-live="polite"
          className="min-w-16 text-center font-semibold text-title tabular-nums"
        >
          {n}
        </output>
        <Button
          variant="secondary"
          size="icon"
          aria-label={t`More`}
          isDisabled={value >= max}
          onPress={() => set(value + 1)}
        >
          +
        </Button>
        {sheetCount !== undefined && startCell && startCell > 1 ? (
          remaining >= 1 && remaining <= max && value !== remaining ? (
            <Button variant="secondary" size="small" onPress={() => set(remaining)}>
              <Trans>Rest of sheet ({remainingText})</Trans>
            </Button>
          ) : null
        ) : sheetCount !== undefined && sheetCount <= max && value !== sheetCount ? (
          <Button variant="secondary" size="small" onPress={() => set(sheetCount)}>
            <Trans>1 sheet ({sheetText})</Trans>
          </Button>
        ) : null}
      </div>
      <p className="m-0 text-small text-ink-2">
        <Trans>
          Stick them on boxes now and name them later: the first scan asks what each one is. This
          location has {left} unclaimed of at most {cap}.
        </Trans>
      </p>
    </section>
  );
}
