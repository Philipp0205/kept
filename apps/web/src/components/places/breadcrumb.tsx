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

/**
 * A path's steps. They wrap; with `oneLine` (a phone's box-first pages) they stay on one line that
 * scrolls sideways, opened at its end, where the nearest steps are, each a thumb tall. Key it by
 * the path, so a new path opens at its end too.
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
    if (!oneLine || !el) return;
    // scrollLeft runs negative in Arabic.
    el.scrollLeft = getComputedStyle(el).direction === 'rtl' ? -el.scrollWidth : el.scrollWidth;
  }, [oneLine]);
  return (
    <ol
      ref={ref}
      className={cn(
        className,
        oneLine &&
          'flex-nowrap overflow-x-auto overscroll-x-contain whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>li]:shrink-0 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:-outline-offset-2',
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
