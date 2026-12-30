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
 * The drawing itself is plan.tsx.
 */
import { Trans } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useLocationMap } from '@/api/map/queries';
import type { MapView } from '@/api/map/types';
import type { LocationSummary } from '@/api/types';
import { ChevronEndIcon } from '@/components/icons';
import { KindIcon } from '@/components/kind-icon';
import { usePlaceTree } from '@/components/places/api';
import { usePlaceName } from '@/components/places/labels';
import { addressOf, locationAddress } from '@/lib/address';
import { useLocationName } from '@/lib/labels';
import {
  LocationCard,
  type LocationCounts,
  type LocationOverview,
  UnplacedPill,
} from './location-card';
import { FloorSwitch, keyOf, Plan } from './plan';
import { floorsOf, isArranged } from './plan-geometry';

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

function FloorPlanCard({
  location,
  counts,
  map,
}: {
  location: LocationSummary;
  counts: LocationCounts | undefined;
  map: MapView;
}) {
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
        <FloorSwitch floors={floors} floor={floor} onChange={setPicked} />
      ) : null}
      <Plan rooms={floor.arranged} places={places} maxHeight={MAX_HEIGHT} />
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
