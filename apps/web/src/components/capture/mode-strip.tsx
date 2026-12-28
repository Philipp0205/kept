/**
 * The mode strip, THING, RECEIPT, LABEL, READING (D34): a labelled radio group, so arrow keys
 * move the choice (mirrored in Arabic) and a screen reader hears "radio, 2 of 4". A swipe across
 * the viewfinder changes it too (`swipeMode`). The last mode is remembered on this device. The
 * first time the camera opens, it carries the `capture.mode_strip` hint (D138).
 */
import { CAPTURE_MODES, type CaptureMode } from '@kept/shared';
import { useLingui } from '@lingui/react/macro';
import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { Radio, RadioGroup, useLocale } from 'react-aria-components';
import { useHint } from '@/components/hints/use-hint';
import { useCurrentTabInView } from '@/components/link-tabs';

const KEY = 'kept.capture.mode';

/** The chips share the width while they fit; one never wraps or shrinks, so its name stays whole. */
const RADIO =
  'flex min-h-11 flex-1 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-md px-1.5 text-center font-semibold text-[11.5px] text-[#BDB7AC] uppercase leading-tight tracking-[0.08em] outline-none data-focus-visible:outline-2 data-focus-visible:outline-offset-1 data-focus-visible:outline-[#F2EFE9] data-selected:bg-amber data-selected:text-amber-ink';

export function storedMode(): CaptureMode {
  try {
    const v = localStorage.getItem(KEY);
    return (CAPTURE_MODES as readonly string[]).includes(v ?? '') ? (v as CaptureMode) : 'thing';
  } catch {
    return 'thing';
  }
}

export function rememberMode(mode: CaptureMode): void {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    // No storage: Thing next time.
  }
}

/**
 * The mode a horizontal swipe lands on: a swipe towards the reading start goes forward, as the
 * strip scrolls. In Arabic the strip runs right to left, so the same finger goes the other way.
 */
export function swipeMode(mode: CaptureMode, dx: number, rtl: boolean): CaptureMode {
  const i = CAPTURE_MODES.indexOf(mode);
  const forward = rtl ? dx > 0 : dx < 0;
  const j = Math.min(CAPTURE_MODES.length - 1, Math.max(0, i + (forward ? 1 : -1)));
  return CAPTURE_MODES[j] as CaptureMode;
}

export function useModeNames(): Record<CaptureMode, string> {
  const { t } = useLingui();
  return {
    thing: t`Thing`,
    receipt: t`Receipt`,
    label: t`Label`,
    reading: t`Reading`,
    room: t`Room`,
  };
}

/**
 * Fades the edge the strip still scrolls towards, so a mode off-screen can be guessed at. No mask
 * at all while every chip fits. `scrollLeft` counts down from 0 in Arabic, hence the `abs`.
 */
function useEdgeFade(ref: RefObject<HTMLElement | null>, rtl: boolean): string | undefined {
  const [before, setBefore] = useState(false);
  const [after, setAfter] = useState(false);
  useLayoutEffect(() => {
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
    // The chips too: a font that loads late widens them, not the strip.
    for (const chip of strip.children) ro?.observe(chip);
    return () => {
      strip.removeEventListener('scroll', measure);
      ro?.disconnect();
    };
  }, [ref]);
  if (!before && !after) return undefined;
  const stops = [
    before ? 'transparent, black 8%' : 'black',
    after ? 'black 92%, transparent' : 'black',
  ];
  return `linear-gradient(to ${rtl ? 'left' : 'right'}, ${stops.join(', ')})`;
}

export function ModeStrip({
  value,
  onChange,
}: {
  value: CaptureMode;
  onChange: (mode: CaptureMode) => void;
}) {
  const { t } = useLingui();
  const names = useModeNames();
  const strip = useRef<HTMLDivElement>(null);
  useHint('capture.mode_strip', strip);
  // On a narrow phone the row scrolls sideways, with the chosen mode in view.
  useCurrentTabInView(strip, value);
  const maskImage = useEdgeFade(strip, useLocale().direction === 'rtl');
  return (
    <RadioGroup
      ref={strip}
      style={maskImage ? { maskImage } : {}}
      aria-label={t`Capture mode`}
      data-tour="capture-mode"
      orientation="horizontal"
      value={value}
      onChange={(v) => onChange(v as CaptureMode)}
      className="mx-3 mt-2.5 flex shrink-0 gap-1.5 overflow-x-auto overscroll-x-contain rounded-[10px] bg-[#141311] p-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {CAPTURE_MODES.map((m) =>
        m === 'room' ? (
          <Radio key={m} value={m} data-tour="capture-room" className={RADIO}>
            {names[m]}
          </Radio>
        ) : (
          <Radio key={m} value={m} className={RADIO}>
            {names[m]}
          </Radio>
        ),
      )}
    </RadioGroup>
  );
}
