/**
 * Where something is: the location, then each place and container down to it. Every
 * step is a link by id, so a move never breaks it; the current page is the last step, not a
 * link. A place step links to its short address when the location's place tree has it (D208;
 * PathStep carries no short ID); a container step keeps its id, which the thing page replaces.
 * Names are user text, so each is bidi-isolated; the separator mirrors in Arabic.
 */
import { useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { Fragment, type ReactNode, useLayoutEffect, useMemo, useRef } from 'react';
import type { PathStep } from '@/api/inventory/types';
import { ChevronEndIcon } from '@/components/icons';
import { addressOf } from '@/lib/address';
import { cn } from '@/lib/utils';
import { usePlaceTree } from './api';
import { usePlaceName } from './labels';

const link =
  'rounded-sm text-ink-2 underline-offset-2 outline-none hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-info';

/** One line takes no width of its own, so a long path scrolls instead of widening the page. */
export const ONE_LINE_NAV = '-my-2 w-0 min-w-full';

/** A wrapping path's links on a phone: a thumb tall, and wider by the gap without moving the text. */
const WRAPPED_LINKS =
  'max-md:[&_a]:-mx-1 max-md:[&_a]:inline-flex max-md:[&_a]:min-h-11 max-md:[&_a]:items-center max-md:[&_a]:px-1';

/** A path on one line, scrolled to its end, where the nearest steps are. */
export function scrollToPathEnd(el: HTMLElement) {
  // scrollLeft runs negative in Arabic.
  el.scrollLeft = getComputedStyle(el).direction === 'rtl' ? -el.scrollWidth : el.scrollWidth;
}

/**
 * Where a step, or the separator between two, starts and ends along the scroll axis: px, growing
 * towards the path's end.
 */
export type StepSpan = { start: number; end: number; separator?: boolean };

/**
 * Where the view of a path scrolled to its end should start, so no step is cut through a letter:
 * `edge`, where it starts now, unless that is inside a step; then the next step's start. The last
 * step has none after it: its own start if it fits in `view` px, else `edge`, and it scrolls.
 * A view that would open with a separator goes on to the step after it, if that fits.
 */
export function wholeStepEdge(edge: number, view: number, steps: StepSpan[]): number {
  const fits = (s: StepSpan) => s.end - s.start <= view;
  // Layout rounds to parts of a pixel: less than one inside a step is at its boundary.
  const at = steps.findIndex((s) => edge - s.start >= 1 && s.end - edge >= 1);
  const cut = steps[at];
  const next = cut && steps[at + 1];
  let from = edge;
  if (next) from = next.start;
  else if (cut && fits(cut)) from = cut.start;

  const first = steps.findIndex((s) => from - s.start < 1);
  const after = steps[first]?.separator ? steps[first + 1] : undefined;
  return after && fits(after) ? after.start : from;
}

/**
 * `scrollToPathEnd`, then on past a step cut at the start edge, and past a separator there. A
 * browser stops scrolling at the content's end, so the path gets that much room after its last
 * step; the returned function takes the room away again.
 */
export function scrollToWholeSteps(el: HTMLElement): () => void {
  const clear = () => el.style.removeProperty('padding-inline-end');
  clear();
  scrollToPathEnd(el);
  const style = getComputedStyle(el);
  const rtl = style.direction === 'rtl';
  const span = (e: Element): StepSpan => {
    const { left, right } = e.getBoundingClientRect();
    // The separators are what a screen reader skips.
    const separator = e.getAttribute('aria-hidden') === 'true';
    return rtl ? { start: -right, end: -left, separator } : { start: left, end: right, separator };
  };
  const edge = span(el).start;
  const by = wholeStepEdge(edge, el.clientWidth, Array.from(el.children, span)) - edge;
  if (by > 0) {
    const padding = Number.parseFloat(style.paddingInlineEnd) || 0;
    el.style.setProperty('padding-inline-end', `${padding + Math.ceil(by)}px`);
  }
  if (by !== 0) el.scrollLeft += rtl ? -by : by;
  return clear;
}

/**
 * A path's steps. They wrap; with `oneLine` (a phone's box-first pages) they stay on one line that
 * scrolls sideways, opened at its end, where the nearest steps are. On a phone each link is a thumb
 * tall either way. Key it by the path, so a new path opens at its end too.
 */
export function PathSteps({
  oneLine = false,
  className,
  children,
}: {
  oneLine?: boolean;
  /** How the steps wrap. */
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (oneLine && el) scrollToPathEnd(el);
  }, [oneLine]);
  return (
    <ol
      ref={ref}
      className={cn(
        className,
        oneLine
          ? 'flex-nowrap overflow-x-auto overscroll-x-contain whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>li]:shrink-0 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:-outline-offset-2'
          : WRAPPED_LINKS,
      )}
    >
      {children}
    </ol>
  );
}

export function Breadcrumb({
  location,
  path,
  current,
  oneLine = false,
}: {
  /** `address`: the location's readable address (D224); its id otherwise. */
  location: { id: string; name: string; address?: string };
  /** The places and containers above the current page, outermost first. */
  path: PathStep[];
  /** The current page's name; left out when the path ends at it already. */
  current?: string;
  /** One line that scrolls sideways, instead of wrapping. */
  oneLine?: boolean;
}) {
  const { t } = useLingui();
  const placeName = usePlaceName();
  const tree = usePlaceTree(location.id);
  const codes = useMemo(
    () => new Map((tree.data?.places ?? []).map((p) => [p.id, p.shortCode])),
    [tree.data],
  );
  return (
    <nav aria-label={t`Path`} {...(oneLine ? { className: ONE_LINE_NAV } : {})}>
      <PathSteps
        key={path.map((s) => s.id).join()}
        oneLine={oneLine}
        className="m-0 flex list-none flex-wrap items-center gap-x-1 gap-y-0.5 p-0 text-[13px] font-medium leading-snug"
      >
        <li>
          <Link to="/loc/$id" params={{ id: location.address ?? location.id }} className={link}>
            <bdi>{location.name}</bdi>
          </Link>
        </li>
        {path.map((step) => (
          <Fragment key={step.id}>
            <Separator />
            <li>
              {step.kind === 'container' ? (
                <Link to="/t/$id" params={{ id: step.id }} className={link}>
                  <bdi>{placeName(step)}</bdi>
                </Link>
              ) : (
                <Link
                  to="/p/$id"
                  params={{ id: addressOf({ id: step.id, shortCode: codes.get(step.id) }) }}
                  className={link}
                >
                  <bdi>{placeName(step)}</bdi>
                </Link>
              )}
            </li>
          </Fragment>
        ))}
        {current !== undefined ? (
          <>
            <Separator />
            <li aria-current="page" className="font-semibold text-ink">
              <bdi>{current}</bdi>
            </li>
          </>
        ) : null}
      </PathSteps>
    </nav>
  );
}

function Separator() {
  return (
    <li aria-hidden="true" className="flex text-ink-3">
      <ChevronEndIcon className="size-3.5" />
    </li>
  );
}
