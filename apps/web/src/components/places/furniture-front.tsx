/**
 * The front of a piece of furniture on its page on a phone, between the map and the cards: you
 * stand before it and see its compartments where they are, what each holds and the boxes in it; a
 * tap looks inside one.
 *
 * Furniture made from a place template has its own grid (a merged compartment across its cells),
 * top left first in every language. Other furniture and closets show the places inside them in the
 * list's order: a few, or shelves and drawers, one above the other, more in a grid about as wide
 * as it is tall. A rack isn't drawn here: its elevation is further down its page.
 *
 * The list under it leaves out what is drawn here (`useFrontPlaces`), so a compartment takes a
 * dragged thing as its row in the list does.
 */
import { Plural, useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { useId, useMemo } from 'react';
import type { BoxNode, FurnitureCompartment, PlaceNode, PlaceView } from '@/api/inventory/types';
import { IdChip } from '@/components/id-chip';
import { addressOf } from '@/lib/address';
import { useFormat } from '@/lib/format';
import { cn } from '@/lib/utils';
import { childrenOf, holdsOf, usePlaceTree } from './api';
import { usePlaceName } from './labels';
import { PlaceCounts } from './rows';
import { DROP_TARGET, useThingDrop } from './thing-drag';

type Cell = Pick<
  FurnitureCompartment,
  'id' | 'name' | 'shortCode' | 'row' | 'col' | 'rows' | 'cols'
>;
type Front = { columns: number; rows: number; cells: Cell[] };

/** At most this many places stand one above the other, whatever they are. */
const STACKED = 4;

/** The compartments and where they are; null for a place with no front to show. */
function frontOf(place: PlaceView, places: PlaceNode[]): Front | null {
  if (place.furniture) {
    const { columns, rows, compartments } = place.furniture;
    const cells = [...compartments].sort((a, b) => a.row - b.row || a.col - b.col);
    return cells.length ? { columns, rows, cells } : null;
  }
  if (place.rack || (place.kindKey !== 'furniture' && place.kindKey !== 'closet')) return null;
  const inside = childrenOf(places).get(place.id) ?? [];
  if (!inside.length) return null;
  const stacked =
    inside.length <= STACKED ||
    inside.every((p) => p.kindKey === 'shelf' || p.kindKey === 'drawer');
  const columns = stacked ? 1 : Math.ceil(Math.sqrt(inside.length));
  return {
    columns,
    rows: Math.ceil(inside.length / columns),
    cells: inside.map(({ id, name, shortCode }, i) => ({
      id,
      name,
      shortCode,
      row: Math.floor(i / columns) + 1,
      col: (i % columns) + 1,
      rows: 1,
      cols: 1,
    })),
  };
}

/** The ids of the places `FurnitureFront` draws for this place; null when it draws nothing. */
export function useFrontPlaces(place: PlaceView): ReadonlySet<string> | null {
  const places = usePlaceTree(place.locationId).data?.places;
  return useMemo(() => {
    const front = frontOf(place, places ?? []);
    return front ? new Set(front.cells.map((cell) => cell.id)) : null;
  }, [place, places]);
}

/** How many labels fit side by side in a compartment this share of the front wide. */
const roomFor = (share: number) => (share === 1 ? 3 : share >= 1 / 2 ? 2 : share >= 1 / 3 ? 1 : 0);

export function FurnitureFront({ place }: { place: PlaceView }) {
  const { t } = useLingui();
  const tree = usePlaceTree(place.locationId).data;
  const drop = useThingDrop(place.locationId);
  const places = tree?.places ?? [];
  const front = frontOf(place, places);
  if (!front) return null;
  const { columns, rows, cells } = front;
  const dropOn = (id: string) => {
    const node = places.find((p) => p.id === id);
    return node ? drop.props({ kind: 'place', place: node, locationId: place.locationId }) : {};
  };
  return (
    <figure
      aria-label={t`Front`}
      data-furniture-front=""
      // As the furniture stands in the room, in every language; many columns scroll sideways.
      dir="ltr"
      className="m-0 min-w-0 overflow-x-auto rounded-lg border-4 border-line bg-sunken"
    >
      <ol
        className="m-0 grid list-none gap-1 p-1"
        style={{
          gridTemplateColumns: `repeat(${columns}, minmax(2.75rem, 1fr))`,
          gridTemplateRows: `repeat(${rows}, minmax(2.75rem, auto))`,
          // Its columns at their narrowest, with the gaps and the padding around them.
          minWidth: `${columns * 3 + 0.25}rem`,
        }}
      >
        {cells.map((cell) => (
          <li
            key={cell.id}
            {...dropOn(cell.id)}
            className={cn('grid min-w-0', DROP_TARGET)}
            style={{
              gridRow: `${cell.row} / span ${cell.rows}`,
              gridColumn: `${cell.col} / span ${cell.cols}`,
            }}
          >
            <FrontCell
              cell={cell}
              node={places.find((p) => p.id === cell.id)}
              holds={holdsOf(places, cell.id)}
              boxes={(tree?.boxes ?? []).filter((b) => b.placeId === cell.id)}
              room={roomFor(cell.cols / columns)}
            />
          </li>
        ))}
      </ol>
      {drop.sheet}
    </figure>
  );
}

function FrontCell({
  cell,
  node,
  holds,
  boxes,
  room,
}: {
  cell: Cell;
  /** It in the place tree, and what it holds; missing while that loads. */
  node: PlaceNode | undefined;
  holds: ReturnType<typeof holdsOf>;
  /** The boxes directly in it: at most 50, so `node` has their number. */
  boxes: BoxNode[];
  /** How many of their labels fit. */
  room: number;
}) {
  const fmt = useFormat();
  const nameOf = usePlaceName();
  const holdsId = useId();
  const labels = boxes.slice(0, room);
  const more = (node?.boxCount ?? 0) - labels.length;
  return (
    <Link
      to="/p/$id"
      params={{ id: addressOf(cell) }}
      aria-label={nameOf(cell)}
      aria-describedby={holdsId}
      data-front-cell={`${cell.row},${cell.col}`}
      className="grid min-h-11 min-w-11 grid-cols-1 content-center justify-items-center gap-1 rounded-sm border border-line bg-surface px-0.5 py-1.5 text-center text-ink outline-none hover:border-ink-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-info"
    >
      <bdi className="line-clamp-2 max-w-full font-semibold text-small hyphens-auto [overflow-wrap:anywhere]">
        {nameOf(cell)}
      </bdi>
      <bdi
        id={holdsId}
        className="min-h-4 max-w-full text-[11px] text-ink-2 leading-4 hyphens-auto [overflow-wrap:anywhere]"
      >
        {!node || !holds ? null : holds.boxes > 0 ? (
          <Plural context="in a place" value={holds.boxes} one="# box" other="# boxes" />
        ) : holds.things > 0 ? (
          <Plural value={holds.things} one="# thing" other="# things" />
        ) : (
          <PlaceCounts place={node} />
        )}
      </bdi>
      {labels.length ? (
        <span
          aria-hidden="true"
          className="flex max-w-full flex-wrap items-center justify-center gap-x-[3px] gap-y-1"
        >
          {labels.map((box) =>
            box.shortCode ? (
              <IdChip key={box.id} code={box.shortCode} />
            ) : (
              // A name on the same tape: IdChip would split it like a code.
              <bdi
                key={box.id}
                className="max-w-full truncate rounded-[3px] bg-[#F0B03A] px-1.5 py-0.5 font-semibold text-[#2E2100] text-[11.5px] leading-[15px]"
              >
                {nameOf(box)}
              </bdi>
            ),
          )}
          {more > 0 ? (
            <span className="text-[11px] text-ink-2 tabular-nums">+{fmt.num(more)}</span>
          ) : null}
        </span>
      ) : null}
    </Link>
  );
}
