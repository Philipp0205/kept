/**
 * Which labels of a batch print: each is ticked until unticked, and a thing batch can start from
 * "Boxes and loose things", which leaves out what is inside a box (its label is on the box, or it
 * needs none of its own). That choice is remembered on this browser, like "Print the place"
 * (print-place.ts), and applied to "Label everything unprinted"; a selection starts all ticked.
 * Ticks made by hand are not remembered. Nothing is stored with a batch: the builder just
 * lists the ticked things or places.
 */
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { LabelCellContent } from '@/api/capture/types';
import { inventoryApi, inventoryKeys } from '@/api/inventory/queries';

export type WhichThings = 'all' | 'boxes';

const WHICH_KEY = 'kept.labels.which';

/** Ids a request reads: the server takes 200, but that many make a URL some proxies refuse. */
const READ = 100;

function remembered(): WhichThings {
  try {
    return localStorage.getItem(WHICH_KEY) === 'boxes' ? 'boxes' : 'all';
  } catch {
    // Storage blocked: all.
    return 'all';
  }
}

function remember(which: WhichThings): void {
  try {
    localStorage.setItem(WHICH_KEY, which);
  } catch {
    // Nothing to keep it in: this builder still follows it.
  }
}

/** The things among `ids` that are inside a box. A box inside a box is still a box: it stays. */
async function readInside(locationId: string, ids: readonly string[]): Promise<Set<string>> {
  const inside = new Set<string>();
  for (let i = 0; i < ids.length; i += READ) {
    const chunk = ids.slice(i, i + READ);
    // The location is named so a hidden Personal's things are read too.
    const page = await inventoryApi.sheet({ locationId, ids: chunk, limit: chunk.length });
    for (const row of page.items) if (row.containerId && !row.isContainer) inside.add(row.id);
  }
  return inside;
}

export function useLabelChoice({
  labels,
  locationId,
  things,
  unprinted,
}: {
  labels: readonly LabelCellContent[];
  locationId: string;
  /** A thing batch, which has the "Which things" choice. */
  things: boolean;
  /** "Label everything unprinted": only there does the remembered choice apply. A selection was
   * picked by hand, so it starts with all of it ticked. */
  unprinted: boolean;
}) {
  // One label (or none) is all there is to print: nothing to choose.
  const choosable = labels.length > 1;
  const [which, setWhich] = useState<WhichThings>(() => (unprinted ? remembered() : 'all'));
  const [byHand, setByHand] = useState<ReadonlyMap<string, boolean>>(new Map());
  const ids = labels.flatMap((l) => (l.targetId ? [l.targetId] : []));
  const enabled = things && choosable;
  const query = useQuery({
    queryKey: [...inventoryKeys.things.sheet({ locationId, ids }), 'inside'],
    queryFn: () => readInside(locationId, ids),
    enabled,
    retry: false,
  });
  const inside = enabled ? query.data : undefined;

  const boxesTick = (l: LabelCellContent) => !inside?.has(l.targetId ?? '');
  const isTicked = (l: LabelCellContent) =>
    !choosable || (byHand.get(l.code) ?? (which !== 'boxes' || boxesTick(l)));
  const ticked = labels.filter(isTicked);
  const key = ticked.map((l) => l.code).join();
  // The same array until the ticks change, for what is measured from it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the ticks.
  const picked = useMemo(() => ticked, [labels, key]);

  const allMatches = ticked.length === labels.length;
  const boxesMatches = !!inside && labels.every((l) => isTicked(l) === boxesTick(l));

  return {
    choosable,
    picked,
    isTicked,
    tick: (l: LabelCellContent, on: boolean) => setByHand((m) => new Map(m).set(l.code, on)),
    /** "Which things" is offered once it is known what is inside a box; never if that failed. */
    offered: !!inside,
    /** The option the ticks match, or neither. */
    which:
      which === 'boxes' && boxesMatches
        ? 'boxes'
        : allMatches
          ? 'all'
          : boxesMatches
            ? 'boxes'
            : null,
    choose: (next: WhichThings) => {
      remember(next);
      setWhich(next);
      setByHand(new Map());
    },
    /** The remembered "Boxes and loose things" isn't applied yet: don't print everything. */
    waiting: enabled && which === 'boxes' && query.isPending,
  } as const;
}
