/**
 * Walking the house on a phone: a place's page leads with what you would see standing there, its
 * places and its boxes, as large cards; a tap goes one level in. ContentsList shows them (`walk`),
 * with the things lying loose as rows under them. A location's page leads with its rooms and floors
 * the same way.
 *
 * The cards are in the order they stand on the location map (D237), back to front and left to
 * right; what nobody arranged follows in the list's own order.
 */
import { builtinType } from '@kept/shared';
import { Plural, Trans } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { lazy, type ReactNode, Suspense, useMemo } from 'react';
import type { PlaceNode, ThingRow, TypeRef } from '@/api/inventory/types';
import type { MapNodeView, MapView } from '@/api/map/types';
import { LabelTape } from '@/components/id-chip';
import { StatusPill } from '@/components/status-pill';
import { TypeIcon } from '@/components/type-icon';
import { addressOf } from '@/lib/address';
import { type holdsOf, useThingsQuery } from './api';
import { boxNotesLine } from './box-notes';
import type { ContentsParent, Entry, EntryQuery } from './contents-list';
import { usePlaceName } from './labels';
import { PlaceIcon } from './place-icon';
import { PlaceCounts } from './rows';
import { TemplateMark } from './template-picture';

/** Something to go into: a place or a box. On a location's page (`on`) only a place: its things are
 * listed at any depth, so a box there is inside a room you go into first. */
export const isCard = (e: Entry, on: ContentsParent['kind']) =>
  e.kind === 'place' || (on !== 'location' && e.thing.isContainer);

export const idOf = (e: Entry) => (e.kind === 'place' ? e.place.id : e.thing.id);

/** On the card or row the page was opened to show (`locate`). */
export const LOCATED = { 'data-located': 'true', 'aria-current': 'true' } as const;

/** Centimetres from front to back within which things stand in one row. */
const ROW_DEPTH = 60;

/** Row by row from the back of the room (the top of the plan), each from left to right. */
export function standingOrder(
  cards: Entry[],
  map: Pick<MapView, 'rooms' | 'nodes'> | undefined,
): Entry[] {
  const at = new Map([...(map?.rooms ?? []), ...(map?.nodes ?? [])].map((x) => [x.id, x.layout]));
  const placed = cards
    .flatMap((card) => {
      const layout = at.get(idOf(card));
      return layout ? [{ card, x: layout.x, z: layout.z }] : [];
    })
    .sort((a, b) => a.z - b.z);
  const rows: (typeof placed)[] = [];
  for (const p of placed) {
    const row = rows.at(-1);
    if (row?.[0] && p.z - row[0].z <= ROW_DEPTH) row.push(p);
    else rows.push([p]);
  }
  return [
    ...rows.flatMap((row) => row.sort((a, b) => a.x - b.x).map((p) => p.card)),
    ...cards.filter((card) => !at.get(idOf(card))),
  ];
}

/**
 * A place's contents with its places and boxes first, in standing order (a location's with its
 * places); `query` as it is while `on` is false. Where a place's contents take more than one page,
 * the boxes are asked for by themselves, so none waits behind "Load more". `map` is the location's,
 * once it has loaded.
 */
export function useWalk(
  parent: ContentsParent,
  on: boolean,
  query: EntryQuery,
  map: MapView | undefined,
): EntryQuery {
  const more = on && parent.kind === 'place' && !!query.data?.pages[0]?.next_cursor;
  const boxes = useThingsQuery(
    parent.kind === 'place' ? { placeId: parent.id, container: 1, limit: 200 } : {},
    more,
  );
  const { kind } = parent;
  return useMemo(() => {
    if (!on || !query.data) return query;
    const loaded = query.data.pages.flatMap((pg) => pg.items);
    const byId = new Map<string, ThingRow>();
    for (const box of boxes.data?.pages.flatMap((pg) => pg.items) ?? []) byId.set(box.id, box);
    for (const e of loaded)
      if (e.kind === 'thing' && isCard(e, kind)) byId.set(e.thing.id, e.thing);
    const cards = standingOrder(
      [
        ...loaded.filter((e) => e.kind === 'place'),
        ...[...byId.values()].map((thing): Entry => ({ kind: 'thing', thing })),
      ],
      map,
    );
    return {
      ...query,
      isPending: query.isPending || boxes.isLoading,
      data: {
        ...query.data,
        pages: query.data.pages.map((pg, i) => ({
          ...pg,
          items: [...(i === 0 ? cards : []), ...pg.items.filter((e) => !isCard(e, kind))],
        })),
      },
    } as EntryQuery;
  }, [on, kind, query, boxes.data, boxes.isLoading, map]);
}

// On demand (shape-thumb.tsx says why): offline before its first use, the icon.
const ShapeThumb = lazy(() =>
  import('./shape-thumb').catch(() => ({ default: ({ icon }: { icon: ReactNode }) => icon })),
);

/** Someone chose the place's icon, or its kind's. */
const placeIconChosen = (place: PlaceNode) => !!(place.icon || place.kindIcon);

/** The type is the account's own, or a built-in given another icon. */
const typeIconChosen = (type: TypeRef | null) =>
  !!type && (!type.builtinKey || type.icon !== builtinType(type.builtinKey)?.icon);

/** Rooms, floors and the Unplaced area aren't furniture: they keep their icon. */
const hasShape = (place: PlaceNode) =>
  !place.isUnplaced && place.kindKey !== 'room' && place.kindKey !== 'floor';

/**
 * A place or a box as a card: its picture, its name and what it holds. The picture is its photo or
 * its template's, else the icon someone chose, else its shape on the map, else its kind's icon.
 */
export function WalkCard({
  entry,
  node,
  holds,
  things,
  notes,
  located = false,
}: {
  entry: Entry;
  /** It on the location map, when it is there. */
  node?: MapNodeView | undefined;
  /** A place's boxes and things, the places inside it included; null while the tree loads. */
  holds?: ReturnType<typeof holdsOf>;
  /** How many things are directly in a box. */
  things?: number | undefined;
  /** The box's notes: with nothing tracked in it, they say what is inside instead of "Empty". */
  notes?: string | null | undefined;
  /** The box the page was opened to show. */
  located?: boolean;
}) {
  const nameOf = usePlaceName();
  if (entry.kind === 'place') {
    const { place } = entry;
    const icon = <PlaceIcon place={place} />;
    return (
      <Link to="/p/$id" params={{ id: addressOf(place) }} data-walk-card="" className={card}>
        <Picture
          url={place.thumbUrl}
          icon={
            placeIconChosen(place) || !hasShape(place) ? (
              icon
            ) : (
              <Suspense fallback={icon}>
                <ShapeThumb
                  of={{ name: place.name, subject: 'place', kindKey: place.kindKey }}
                  node={node}
                  icon={icon}
                />
              </Suspense>
            )
          }
        >
          {place.thumbUrl && place.thumbFromTemplate ? <TemplateMark /> : null}
        </Picture>
        <span className={words}>
          <bdi className={cardName}>{nameOf(place)}</bdi>
          <span className="text-small text-ink-2">
            {holds && holds.boxes > 0 ? (
              <Plural context="in a place" value={holds.boxes} one="# box" other="# boxes" />
            ) : holds && holds.things > 0 ? (
              <Plural value={holds.things} one="# thing" other="# things" />
            ) : (
              <PlaceCounts place={place} />
            )}
          </span>
        </span>
      </Link>
    );
  }
  const { thing } = entry;
  const notesLine = things === undefined ? null : boxNotesLine(things, notes);
  const icon = <TypeIcon icon={thing.type?.icon} />;
  return (
    <Link
      to="/t/$id"
      params={{ id: addressOf(thing) }}
      data-walk-card=""
      {...(located ? LOCATED : {})}
      className={card}
    >
      <Picture
        url={thing.thumbUrl}
        icon={
          typeIconChosen(thing.type) ? (
            icon
          ) : (
            <Suspense fallback={icon}>
              <ShapeThumb
                of={{
                  name: thing.name,
                  subject: 'thing',
                  typeKey: thing.type?.builtinKey ?? null,
                  isContainer: thing.isContainer,
                }}
                node={node}
                icon={icon}
              />
            </Suspense>
          )
        }
      />
      <span className={words}>
        <span className={cardName}>
          {thing.name ? <bdi>{thing.name}</bdi> : <Trans>Untitled draft</Trans>}
        </span>
        {(thing.labelPrinted && thing.shortCode) || thing.derivedState.length ? (
          <span className="flex flex-wrap items-center gap-1.5">
            <LabelTape code={thing.shortCode} printed={thing.labelPrinted} />
            {thing.derivedState.map((s) => (
              <StatusPill key={s} state={s} lifecycle={thing.lifecycle} />
            ))}
          </span>
        ) : null}
        {/* A preview, so one line is enough (the box's page has it all). */}
        {notesLine ? (
          <span className="truncate text-small text-ink-3">
            <bdi>{notesLine}</bdi>
          </span>
        ) : things === undefined ? null : (
          <span className="text-small text-ink-2">
            {things > 0 ? (
              <Plural value={things} one="# thing" other="# things" />
            ) : (
              <Trans>Empty</Trans>
            )}
          </span>
        )}
      </span>
    </Link>
  );
}

const card =
  'grid h-full content-start text-ink outline-none hover:bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-info';
const words = 'grid min-w-0 gap-1 px-3 py-2.5';
const cardName = 'font-semibold text-[15px] leading-snug hyphens-auto [overflow-wrap:anywhere]';

function Picture({
  url,
  icon,
  children,
}: {
  url: string | null | undefined;
  icon: ReactNode;
  children?: ReactNode;
}) {
  return (
    <span
      aria-hidden="true"
      className="relative grid aspect-[2/1] w-full grid-cols-1 grid-rows-1 place-items-center overflow-hidden bg-sunken text-ink-3 [&_svg]:size-10"
    >
      {url ? <img src={url} alt="" className="size-full object-cover" /> : icon}
      {children}
    </span>
  );
}
