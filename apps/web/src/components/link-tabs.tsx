/**
 * Tabs that are links (settings sections): each is its own URL, so every state can be linked.
 * Styled like the Tabs primitive. On a narrow phone the tabs keep one row that
 * scrolls sideways, with the current tab brought into view and the edge with more behind it faded;
 * a label is never cut with … or wrapped (UI audit L1: Settings, Admin, Account and AI usage's
 * tabs wrapped onto a second row at 375 px, with the underline on either row).
 */
import { useLingui } from '@lingui/react/macro';
import { Link, type LinkProps, useLocation } from '@tanstack/react-router';
import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { useLocale } from 'react-aria-components';
import { useSectionTabs } from '@/components/page';

export type LinkTab = {
  key: string;
  label: ReactNode;
  link: LinkProps;
  /** Marks the tab current on a sub-page it doesn't prefix (Members → Invite). */
  current?: boolean;
};

/**
 * The strip: one row, scrolled sideways when the tabs don't fit, with no scroll bar drawn. The
 * baseline is an inset shadow rather than a border the tabs overlap with `-mb-px`: a scrolling
 * box clips whatever hangs below it. The scroll padding keeps a tab focused from the keyboard
 * clear of the faded edge.
 */
export const tabStripClass =
  'flex scroll-px-6 gap-x-1 overflow-x-auto overscroll-x-contain shadow-[inset_0_-1px_0_var(--line)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden';

/** One tab in a strip: it never wraps and never shrinks, so its label stays whole. */
export const stripTabClass =
  'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap border-b-2 border-transparent px-3 py-2.5 font-semibold text-[14px] leading-tight text-ink-3 outline-none';

/** Room kept after the current tab, so its label stays clear of the fade. */
const END_ROOM = 24;
/** Room kept before the first tab in view: the gap and the previous tab's padding, no lettering. */
const START_ROOM = 12;

/**
 * Scrolls a strip sideways so its current tab (aria-current, React Aria's data-selected, or the
 * router's data-status=active) is in view, without moving the page. It stops just before a tab
 * starts, so the row doesn't open on a sliver of a label, or at the row's end when that comes
 * first. Runs when `key` changes.
 */
export function useCurrentTabInView(
  ref: RefObject<HTMLElement | null>,
  key: unknown,
  rtl: boolean,
) {
  useLayoutEffect(() => {
    void key;
    const strip = ref.current;
    if (!strip) return;
    bringCurrentTabInView(strip, rtl);
    if (document.fonts?.status !== 'loading') return;
    // A font that loads late resizes the tabs: line up afresh, unless the reader has scrolled since.
    const placed = strip.scrollLeft;
    let live = true;
    void document.fonts.ready.then(() => {
      if (!live || strip.scrollLeft !== placed) return;
      strip.scrollLeft = 0;
      bringCurrentTabInView(strip, rtl);
    });
    return () => {
      live = false;
    };
  }, [ref, key, rtl]);
}

function bringCurrentTabInView(strip: HTMLElement, rtl: boolean) {
  if (strip.scrollWidth <= strip.clientWidth) return;
  const tab = strip.querySelector<HTMLElement>(
    '[aria-current=page], [data-selected], [data-status=active]',
  );
  if (!tab) return;
  // Everything is measured from the row's reading start; `scrollLeft` runs negative in Arabic.
  const s = strip.getBoundingClientRect();
  const scrolled = Math.abs(strip.scrollLeft);
  const startOf = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (rtl) return scrolled + s.right - r.right;
    return scrolled + r.left - s.left;
  };
  const start = startOf(tab) - START_ROOM;
  const end = startOf(tab) + tab.getBoundingClientRect().width + END_ROOM - strip.clientWidth;
  let to: number;
  if (end > scrolled) {
    // On to the next tab's start, unless that would pass the current one (wider than the strip).
    const stops = [...strip.children].map((el) => startOf(el) - START_ROOM);
    to = stops.find((x) => x >= end && x <= start) ?? end;
  } else if (start < scrolled) to = start;
  else return;
  to = Math.min(strip.scrollWidth - strip.clientWidth, Math.max(0, to));
  strip.scrollLeft = rtl ? -to : to;
}

/**
 * Fades the edge the strip still scrolls towards, so a tab off-screen can be guessed at. No mask
 * at all while every tab fits. `scrollLeft` counts down from 0 in Arabic, hence the `abs`.
 * `count` is the number of tabs: one that arrives late is measured too.
 */
export function useEdgeFade(
  ref: RefObject<HTMLElement | null>,
  rtl: boolean,
  count: number,
): string | undefined {
  const [before, setBefore] = useState(false);
  const [after, setAfter] = useState(false);
  useLayoutEffect(() => {
    void count;
    const strip = ref.current;
    if (!strip) return;
    const measure = () => {
      const scrolled = Math.abs(strip.scrollLeft);
      setBefore(scrolled > 1);
      setAfter(strip.scrollWidth - strip.clientWidth - scrolled > 1);
    };
    measure();
    strip.addEventListener('scroll', measure, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(strip);
    // The tabs too: a font that loads late widens them, not the strip.
    for (const tab of strip.children) ro?.observe(tab);
    return () => {
      strip.removeEventListener('scroll', measure);
      ro?.disconnect();
    };
  }, [ref, count]);
  if (!before && !after) return undefined;
  const stops = [
    before ? 'transparent, black 8%' : 'black',
    after ? 'black 92%, transparent' : 'black',
  ];
  return `linear-gradient(to ${rtl ? 'left' : 'right'}, ${stops.join(', ')})`;
}

export function LinkTabs({ tabs, label }: { tabs: LinkTab[]; label?: string }) {
  const { t } = useLingui();
  const strip = useRef<HTMLDivElement>(null);
  const href = useLocation({ select: (l) => l.href });
  const rtl = useLocale().direction === 'rtl';
  useCurrentTabInView(strip, href, rtl);
  const maskImage = useEdgeFade(strip, rtl, tabs.length);
  // Every tab of the section shares one width under Full width (components/page.tsx).
  useSectionTabs();
  return (
    // min-w-0: a grid item sizes to its content's min-content, and a whole row of tabs would
    // widen the page past the phone's edge; only the strip inside scrolls.
    <nav aria-label={label ?? t`Sections`} className="min-w-0">
      <div ref={strip} style={maskImage ? { maskImage } : {}} className={tabStripClass}>
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            {...tab.link}
            {...(tab.current ? { 'aria-current': 'page' as const } : {})}
            className={`${stripTabClass} hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-info aria-[current=page]:border-amber aria-[current=page]:text-ink data-[status=active]:border-amber data-[status=active]:text-ink`}
          >
            {tab.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
