/**
 * The selection bar (#366): one bar for a place's List, its Grid and the spreadsheet. It says
 * how many are selected (announced to screen readers as it changes), carries the host's own
 * actions first (Move, Tags, Set a field: what the host stages or does at once), then the ones
 * that are the same everywhere: Pick up into this phone's carrying tray (D175, works offline),
 * Print labels where the Labels module is on, Add to incident and Claim pack for owners and
 * admins (D158, online), the host's Trash, and Done.
 *
 * Precached: the List's Pick up must work offline. What it opens on demand loads on demand.
 */
import { can } from '@kept/shared';
import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAllLocations } from '@/api/queries';
import { CheckIcon, ChevronDownIcon } from '@/components/icons';
import { AddToIncidentSheet } from '@/components/incidents/lazy';
import { useScanStore } from '@/components/scan/use-scan-store';
import { TrayIcon } from '@/components/tray/tray-icon';
import { pickUp } from '@/components/tray/use-tray';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { useFormat } from '@/lib/format';
import { useOnline } from '@/lib/online';
import { cn } from '@/lib/utils';

/** The CSS variable the compact bar's height is published in, for the list to leave room for. */
export const SELECTION_BAR_HEIGHT = '--selection-bar-h';

/**
 * The compact bar's place: it stands on the phone's bottom navigation (whichever one is shown, the
 * five tabs or the box-first three, as tall as it measures) or, with none, on the safe area. It
 * publishes its own height so the list can scroll its last row clear of it.
 */
function useCompactBarLayout(active: boolean) {
  const bar = useRef<HTMLDivElement>(null);
  const [below, setBelow] = useState(0);
  useLayoutEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    const nav = document.querySelector<HTMLElement>('[data-tab-bar]');
    const measure = () => {
      setBelow(nav && nav.getClientRects().length > 0 ? nav.offsetHeight : 0);
      if (bar.current)
        root.style.setProperty(SELECTION_BAR_HEIGHT, `${bar.current.offsetHeight}px`);
    };
    measure();
    window.addEventListener('resize', measure);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (observer) {
      if (nav) observer.observe(nav);
      if (bar.current) observer.observe(bar.current);
    }
    return () => {
      window.removeEventListener('resize', measure);
      observer?.disconnect();
      root.style.removeProperty(SELECTION_BAR_HEIGHT);
    };
  }, [active]);
  return { bar, below };
}

export function SelectionBar({
  ids,
  locationId,
  collapsed = false,
  compact = false,
  selectAll,
  primary,
  children,
  trash,
  doneLabel,
  onDone,
}: {
  /** The selected things, in the list's order. */
  ids: readonly string[];
  locationId: string;
  /** Nothing selected and nothing to show: only the announcement stays, so the first tick is
   * heard too (the spreadsheet shows the bar once a row is selected). */
  collapsed?: boolean;
  /** A phone's compact bar: fixed above the bottom navigation, with the count, `selectAll`, `primary`
   * and Done in view and everything else behind "More actions". Not with `collapsed`. */
  compact?: boolean;
  /** The host's Select all: beside Done on the compact bar's first row. */
  selectAll?: ReactNode;
  /** The host's main action (Move): the compact bar's second row shares its width with "More
   * actions". Shown after `selectAll` in the full bar too, so the order there is as it was. */
  primary?: ReactNode;
  /** The host's other actions: Tags, Set a field. */
  children?: ReactNode;
  /** The host's Send to Trash. */
  trash?: ReactNode;
  doneLabel: ReactNode;
  /** Done, and after an action that ends the selection (picked up, added to an incident). */
  onDone: () => void;
}) {
  const { t } = useLingui();
  const fmt = useFormat();
  const navigate = useNavigate();
  const online = useOnline();
  const here = useAllLocations().data?.find((l) => l.id === locationId);
  const modules = here ? (here.effectiveModules ?? here.modules) : [];
  const canLabel = !!here && modules.includes('labels') && can(here.role, 'labels.use');
  const canIncident =
    !!here && modules.includes('warranties') && can(here.role, 'incidents.manage');
  const n = ids.length;
  const none = n === 0;

  // "Pick up" (D175): into this phone's carrying tray.
  const trayStore = useScanStore();
  const [pickingUp, setPickingUp] = useState(false);
  const pickUpSelected = async () => {
    if (!trayStore || none) return;
    setPickingUp(true);
    try {
      const carried = await pickUp(trayStore, [...ids]);
      toast({
        title: plural(n, { one: 'Picked up # thing', other: 'Picked up # things' }),
        description: plural(carried.length, { one: 'Carrying #', other: 'Carrying #' }),
        tone: 'ok',
        action: {
          label: t`Scan destination`,
          onAction: () => void navigate({ to: '/scan', search: { tray: 1 } }),
        },
      });
      onDone();
    } catch {
      toast({ title: t`Couldn't pick them up on this phone.`, tone: 'danger' });
    } finally {
      setPickingUp(false);
    }
  };
  const [incidentFor, setIncidentFor] = useState<string[]>([]);

  const count = none ? (
    <Trans>Choose things</Trans>
  ) : (
    <Trans>
      <span className="tabular-nums">{fmt.num(n)}</span> selected
    </Trans>
  );
  const { bar, below } = useCompactBarLayout(compact && !collapsed);
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const done = (
    <Button size="small" variant="ghost" onPress={onDone}>
      {doneLabel}
    </Button>
  );
  // Each action is rendered once: in the full bar after the host's `primary` ones, in the compact
  // bar inside the "More actions" panel, which stays mounted while it's folded (hidden), so a
  // dialog an action opened, and its lazy chunk, never go with it.
  const more = (
    <>
      {children}
      {trayStore ? (
        <Button
          size="small"
          variant="secondary"
          isDisabled={none}
          isPending={pickingUp}
          onPress={() => void pickUpSelected()}
          className="[&_svg]:size-4"
        >
          <TrayIcon />
          <Trans>Pick up</Trans>
        </Button>
      ) : null}
      {canLabel ? (
        <Button
          size="small"
          variant="secondary"
          isDisabled={none}
          onPress={() =>
            void navigate({ to: '/labels', search: { loc: locationId, things: ids.join(',') } })
          }
        >
          <Trans>Print labels</Trans>
        </Button>
      ) : null}
      {canIncident ? (
        <>
          <Button
            size="small"
            variant="secondary"
            isDisabled={none || !online}
            onPress={() => setIncidentFor([...ids])}
          >
            <Trans>Add to incident</Trans>
          </Button>
          <Button
            size="small"
            variant="secondary"
            isDisabled={none || !online}
            onPress={() =>
              void navigate({
                to: '/reports/$kind',
                params: { kind: 'claim-pack' },
                search: { loc: locationId, things: ids.join(',') },
              })
            }
          >
            <Trans>Claim pack</Trans>
          </Button>
        </>
      ) : null}
      {trash}
    </>
  );
  const compactBar = (
    <div
      ref={bar}
      role="toolbar"
      aria-label={t`Selection`}
      data-selection-bar="compact"
      style={{ insetBlockEnd: below }}
      className={cn(
        'fixed inset-x-0 z-30 grid grid-cols-1 gap-1.5 border-t border-line bg-surface pt-2 ps-[max(0.5rem,env(safe-area-inset-left))] pe-[max(0.5rem,env(safe-area-inset-right))] md:hidden',
        below > 0 ? 'pb-2' : 'pb-[calc(0.5rem+env(safe-area-inset-bottom))]',
      )}
    >
      <div className="flex items-center gap-1.5 [&>button]:shrink-0 [&>button]:whitespace-nowrap">
        <span aria-hidden="true" className="min-w-0 flex-1 truncate ps-1 text-[14px] font-medium">
          {count}
        </span>
        {selectAll}
        {done}
      </div>
      <div className="flex gap-1.5 [&>button]:min-w-0 [&>button]:flex-auto">
        {primary}
        <Button
          size="small"
          variant="secondary"
          aria-expanded={expanded}
          aria-controls={panelId}
          onPress={() => setExpanded((x) => !x)}
          className="[&_svg]:size-4 [&_svg]:shrink-0"
        >
          <Trans>More actions</Trans>
          <ChevronDownIcon className={cn('transition-transform', expanded && 'rotate-180')} />
        </Button>
      </div>
      <div
        id={panelId}
        hidden={!expanded}
        className={cn(
          'max-h-[min(40dvh,14rem)] flex-wrap items-center gap-2 overflow-y-auto overscroll-contain',
          expanded ? 'flex' : 'hidden',
        )}
      >
        {more}
      </div>
    </div>
  );
  return (
    <>
      {/* The count, announced as it changes: always here, so the first tick is announced too. */}
      <p role="status" className="sr-only">
        {collapsed ? null : count}
      </p>
      {collapsed ? null : compact ? (
        createPortal(compactBar, document.body)
      ) : (
        <div
          role="toolbar"
          aria-label={t`Selection`}
          className="flex flex-wrap items-center gap-2 rounded-[10px] border border-line bg-surface p-2"
        >
          <span
            aria-hidden="true"
            className="flex flex-1 items-center gap-2 ps-1 text-[14px] font-medium"
          >
            <CheckIcon className="size-4" />
            {count}
          </span>
          {selectAll}
          {primary}
          {more}
          {done}
        </div>
      )}
      {incidentFor.length ? (
        <AddToIncidentSheet
          locationId={locationId}
          thingIds={incidentFor}
          onClose={() => setIncidentFor([])}
          onAdded={onDone}
        />
      ) : null}
    </>
  );
}
