/**
 * The batch builder's label options in one card: what the QR holds, "What the label shows" and
 * "Print the place" (qr.ts, label-look.ts, print-place.ts). Collapsed to the choices in use, like
 * the stock picker above it: they are remembered on this browser and rarely change, and on a phone
 * the cards pushed Print and the preview off the first screen. "Change" shows the controls,
 * "Done" collapses them again.
 *
 * The summary names only what applies to this stock and batch, in the controls' own order.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useFormat } from '@/lib/format';
import { type LabelLook, useLabelLook } from './label-look';
import { LabelLookChoice } from './label-look-choice';
import { usePrintPlace } from './print-place';
import { useQrContent } from './qr';
import { PrintPlaceChoice, QrContentPicker } from './stock-picker';

export function LabelOptions({
  qr,
  place,
}: {
  /** The stock has a QR code. */
  qr: boolean;
  /** These labels can print a place. */
  place: boolean;
}) {
  const { t } = useLingui();
  const fmt = useFormat();
  const content = useQrContent();
  const look = useLabelLook();
  const printPlace = usePrintPlace();
  const [open, setOpen] = useState(false);
  const controls = useRef<HTMLElement>(null);
  const change = useRef<HTMLButtonElement>(null);
  // The button pressed goes away with its half: focus moves to the other one, never to the page.
  const pressed = useRef(false);
  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    if (open) controls.current?.focus({ preventScroll: true });
    else change.current?.focus();
  }, [open]);
  const show = (next: boolean) => {
    pressed.current = true;
    setOpen(next);
  };

  if (open) {
    return (
      <section
        ref={controls}
        tabIndex={-1}
        aria-label={t`Label options`}
        className="grid gap-5 outline-none"
      >
        {qr ? <QrContentPicker /> : null}
        <LabelLookChoice />
        {place ? <PrintPlaceChoice /> : null}
        <Button
          variant="secondary"
          className="min-h-11 justify-self-start"
          aria-label={t`Done with label options`}
          aria-expanded
          onPress={() => show(false)}
        >
          <Trans>Done</Trans>
        </Button>
      </section>
    );
  }

  const looks: Record<LabelLook, string> = {
    standard: t`Everything`,
    qr: t`QR code and writing space`,
    blank: t`Blank`,
  };
  const summary = [
    ...(qr ? [content === 'code' ? t`The code only` : t`The link`] : []),
    looks[look],
    ...(place ? [printPlace ? t`Print the place` : t`Without the place`] : []),
  ].join(fmt.sep);
  return (
    <div className="grid gap-2.5">
      <span className="font-semibold text-[12px] leading-none tracking-[.02em] text-ink-3">
        <Trans>Label options</Trans>
      </span>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-line bg-surface p-3.5 text-ink">
        <span className="min-w-40 flex-1 font-semibold text-[16px] leading-snug">{summary}</span>
        <Button
          ref={change}
          variant="secondary"
          className="min-h-11 ms-auto"
          aria-label={t`Change label options`}
          aria-expanded={false}
          onPress={() => show(true)}
        >
          <Trans>Change</Trans>
        </Button>
      </div>
    </div>
  );
}
