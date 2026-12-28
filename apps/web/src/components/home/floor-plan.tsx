/**
 * A location on a phone's Home as its floor plan: the rooms where the location map (D237) has
 * them, seen from above, each a link to its place with what it holds. It stands in for the
 * location's card once somebody arranged a room; until then the card stays, with a link to the map
 * under it, and while the map loads or can't be read, the card alone.
 *
 * - **Floors:** one at a time, with a switch where more than one has rooms; it opens on the first
 *   with an arranged room.
 * - **Rooms nobody arranged** have no position to draw, so they are links under the plan.
 * - **Direction:** a plan is a picture of the flat, so it isn't mirrored right to left; the names
 *   and counts in it keep their own direction.
 *
 * The walls are an SVG; the links lie over it as HTML, so their text keeps its size and wraps.
 */
import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import type { PlaceNode } from '@/api/inventory/types';
import { useLocationMap } from '@/api/map/queries';
import type { MapView } from '@/api/map/types';
import type { LocationSummary } from '@/api/types';
import { ChevronEndIcon } from '@/components/icons';
import { KindIcon } from '@/components/kind-icon';
import { subtreeOf, usePlaceTree } from '@/components/places/api';
import { usePlaceName } from '@/components/places/labels';
import { Segmented } from '@/components/ui/segmented';
import { addressOf, locationAddress } from '@/lib/address';
import { sep } from '@/lib/format';
import { useLocationName } from '@/lib/labels';
import {
  LocationCard,
  type LocationCounts,
  type LocationOverview,
  UnplacedPill,
} from './location-card';
import {
  type ArrangedRoom,
  boundsOf,
  floorsOf,
  frameOf,
  isArranged,
  type PlanFloor,
  placeIn,
} from './plan-geometry';

/** The no-floor level's key in the switch. */
const NO_FLOOR = '_';
const keyOf = (floor: PlanFloor) => floor.id ?? NO_FLOOR;

/** The tallest a plan gets, in pixels: a long, narrow flat is drawn narrower instead. */
const MAX_HEIGHT = 480;

type Props = {
  location: LocationSummary;
  counts?: LocationCounts;
  overview?: LocationOverview;
};

/** The location's floor plan, or its card while there is none to draw. Once the map is read, a link
 * to it goes under the card, except for a viewer of a location with no rooms: its map is empty, and
 * they can't start one. */
export function LocationPlan(props: Props) {
  const map = useLocationMap(props.location.id).data;
  if (map?.rooms.some(isArranged))
    return <FloorPlanCard location={props.location} counts={props.counts} map={map} />;
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[1fr_auto]">
      <LocationCard {...props} />
      {map && (map.canArrange || map.rooms.length > 0) ? (
        <div className="px-3">
          <MapLink location={props.location} canArrange={map.canArrange} />
        </div>
      ) : null}
    </div>
  );
}

/** To the location's map: to arrange it, or for a viewer to look at it. */
function MapLink({ location, canArrange }: { location: LocationSummary; canArrange: boolean }) {
  return (
    <Link
      to="/loc/$id"
      params={{ id: locationAddress(location) }}
      search={{ view: 'map' }}
      className="inline-flex min-h-11 items-center font-semibold text-[13px] text-ink-2 outline-none hover:text-ink focus-visible:outline-2 focus-visible:outline-info"
    >
      {canArrange ? <Trans>Arrange the map</Trans> : <Trans>Open the map</Trans>}
    </Link>
  );
}

/** What is in a room, the places inside it included: its boxes and its things. The things in a box
 * aren't among them, but whatever holds things counts as a box, so a room with no boxes has all its
 * things here. Null while the place tree loads. */
function holdsOf(places: PlaceNode[], roomId: string): { boxes: number; things: number } | null {
  const ids = subtreeOf(places, roomId);
  const inside = places.filter((p) => ids.has(p.id));
  if (inside.length === 0) return null;
  return {
    boxes: inside.reduce((n, p) => n + p.boxCount, 0),
    things: inside.reduce((n, p) => n + p.thingCount, 0),
  };
}

function FloorPlanCard({
  location,
  counts,
  map,
}: {
  location: LocationSummary;
  counts: LocationCounts | undefined;
  map: MapView;
}) {
  const { t } = useLingui();
  const nameOf = useLocationName();
  const placeName = usePlaceName();
  const tree = usePlaceTree(location.id);
  const [picked, setPicked] = useState<string | null>(null);
  const floors = floorsOf(map);
  const floor =
    floors.find((f) => keyOf(f) === picked) ?? floors.find((f) => f.arranged.length > 0);
  if (!floor) return null;
  const places = tree.data?.places ?? [];
  const unplaced = counts?.unplacedCount ?? 0;
  const params = { id: locationAddress(location) };
  return (
    <div
      data-floor-plan=""
      className="grid min-w-0 content-start gap-2 rounded-xl border border-line bg-surface p-3"
    >
      <Link
        to="/loc/$id"
        params={params}
        className="-my-1 flex min-h-11 items-center gap-2 font-semibold text-[15px] leading-snug text-ink outline-none [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-info"
      >
        <KindIcon
          kind={location.kind}
          icon={location.icon}
          className="size-[18px] shrink-0 text-ink-2"
        />
        <bdi className="min-w-0">{nameOf(location)}</bdi>
        <ChevronEndIcon className="ms-auto size-[18px] shrink-0 text-ink-3" />
      </Link>
      {floors.length > 1 ? (
        <Segmented
          aria-label={t`Floor`}
          value={keyOf(floor)}
          onChange={setPicked}
          options={floors.map((f) => ({
            id: keyOf(f),
            label: f.id === null ? t`Not on a floor` : (f.name ?? ''),
          }))}
        />
      ) : null}
      <Plan rooms={floor.arranged} places={places} />
      {floor.unarranged.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 text-[13px] text-ink-2">
          <span>
            <Trans>Not on the plan yet:</Trans>
          </span>
          {floor.unarranged.map((room) => (
            <Link
              key={room.id}
              to="/p/$id"
              params={{ id: addressOf(room) }}
              className="inline-flex min-h-11 items-center rounded-full border border-line bg-paper px-3.5 text-ink outline-none [overflow-wrap:anywhere] hover:border-ink-3 focus-visible:outline-2 focus-visible:outline-info"
            >
              <bdi>{placeName(room)}</bdi>
            </Link>
          ))}
        </div>
      ) : null}
      <div className="-mb-1 flex flex-wrap items-center justify-between gap-x-3">
        <MapLink location={location} canArrange={map.canArrange} />
        {unplaced > 0 ? (
          <Link
            to="/loc/$id"
            params={params}
            className="inline-flex min-h-11 items-center outline-none focus-visible:outline-2 focus-visible:outline-info"
          >
            <UnplacedPill n={unplaced} />
          </Link>
        ) : null}
      </div>
    </div>
  );
}

/** One floor's arranged rooms; nothing where it has none. */
function Plan({ rooms, places }: { rooms: ArrangedRoom[]; places: PlaceNode[] }) {
  const bounds = boundsOf(rooms.map((r) => r.layout));
  if (!bounds) return null;
  const frame = frameOf(bounds);
  const ratio = frame.w / frame.d;
  // Outdoors first, so a wall it shares with a room is drawn solid.
  const drawn = [...rooms].sort(
    (a, b) => Number(a.layout.kind === 'room') - Number(b.layout.kind === 'room'),
  );
  return (
    <div
      dir="ltr"
      className="relative mx-auto"
      style={{ aspectRatio: ratio, width: `min(100%, ${Math.round(MAX_HEIGHT * ratio)}px)` }}
    >
      <svg
        viewBox={`${frame.x} ${frame.z} ${frame.w} ${frame.d}`}
        aria-hidden="true"
        className="block size-full"
      >
        {drawn.map(({ id, layout: r }) => (
          <rect
            key={id}
            x={r.x}
            y={r.z}
            width={r.w}
            height={r.d}
            data-kind={r.kind}
            vectorEffect="non-scaling-stroke"
            style={
              r.kind === 'room'
                ? { fill: 'var(--paper)', stroke: 'var(--ink-2)', strokeWidth: 2 }
                : {
                    fill: 'color-mix(in srgb, var(--ok) 8%, var(--surface))',
                    stroke: 'var(--ink-3)',
                    strokeWidth: 1.5,
                    strokeDasharray: '5 4',
                  }
            }
          />
        ))}
      </svg>
      {rooms.map((room) => (
        <RoomLink
          key={room.id}
          room={room}
          holds={holdsOf(places, room.id)}
          at={placeIn(frame, room.layout)}
        />
      ))}
    </div>
  );
}

/** A room on the plan: its name, and its boxes or else its things. A room too small for both
 * keeps the name; the link's own name always has both. */
function RoomLink({
  room,
  holds,
  at,
}: {
  room: ArrangedRoom;
  /** Null while the place tree loads, and then there is no count. */
  holds: ReturnType<typeof holdsOf>;
  at: ReturnType<typeof placeIn>;
}) {
  const name = usePlaceName()(room);
  const count = !holds
    ? null
    : holds.boxes > 0
      ? plural(holds.boxes, { one: '# box', other: '# boxes' })
      : plural(holds.things, { one: '# thing', other: '# things' });
  return (
    <Link
      to="/p/$id"
      params={{ id: addressOf(room) }}
      aria-label={count ? `${name}${sep()}${count}` : name}
      className="absolute flex flex-col items-center overflow-hidden px-0.5 py-1 text-center text-ink leading-tight outline-none [container-type:size] [justify-content:safe_center] hover:bg-sunken/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-info"
      style={{
        insetInlineStart: `${at.x}%`,
        top: `${at.z}%`,
        width: `${at.w}%`,
        height: `${at.d}%`,
      }}
    >
      <bdi className="max-w-full font-semibold text-[12.5px] hyphens-auto [overflow-wrap:anywhere] [@container(max-width:64px)]:text-[11px]">
        {name}
      </bdi>
      {count ? (
        <bdi className="max-w-full text-[11.5px] text-ink-2 tabular-nums [@container(max-height:44px)]:hidden [@container(max-width:52px)]:hidden">
          {count}
        </bdi>
      ) : null}
    </Link>
  );
}
