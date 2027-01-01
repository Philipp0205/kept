/**
 * A thing's row or tile in a list with a Select mode: a long press starts selecting with that
 * thing, and while selecting a tap anywhere on it ticks or unticks it instead of opening it. The
 * Select button and the checkboxes stay the way without a long press; the keyboard's Enter on the
 * link still opens the thing.
 */
import type { MouseEvent, ReactNode } from 'react';
import { useLongPress } from '@/lib/use-long-press';
import { cn } from '@/lib/utils';

export function SelectableRow({
  canSelect,
  selecting,
  onStart,
  onToggle,
  className,
  children,
}: {
  /** The viewer may select here, as for the Select button. */
  canSelect: boolean;
  selecting: boolean;
  /** A long press while not selecting: select, starting with this one. */
  onStart: () => void;
  /** A tap while selecting; `shift` when Shift was held. */
  onToggle: (shift: boolean) => void;
  className?: string | undefined;
  children: ReactNode;
}) {
  const { props } = useLongPress(onStart, { enabled: canSelect && !selecting });
  const tap = {
    onClickCapture: (e: MouseEvent) => {
      // No click count is the keyboard's; the checkbox (and its label) ticks by itself.
      if (e.detail === 0 || (e.target as Element).closest('label, input')) return;
      // As in upstream's rows: Cmd/Ctrl/Alt-click on a link is the browser's (a new tab).
      if ((e.metaKey || e.ctrlKey || e.altKey) && (e.target as Element).closest('a[href]')) return;
      e.preventDefault();
      e.stopPropagation();
      onToggle(e.shiftKey);
    },
    // Shift-click selects rows, not the text between them.
    onMouseDown: (e: MouseEvent) => {
      if (e.shiftKey) e.preventDefault();
    },
  };
  return (
    <div
      {...props}
      {...(canSelect && selecting ? tap : {})}
      // Before any press: iOS starts its link callout or text selection too early to stop it then.
      className={cn(canSelect && 'select-none [-webkit-touch-callout:none]', className)}
    >
      {children}
    </div>
  );
}
