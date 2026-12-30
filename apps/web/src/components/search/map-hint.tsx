/**
 * "Show on the map" at the end of a found thing's row, on a phone: the page of the place that holds
 * it, where the map on top marks the furniture and the cards under it the box (`locate`). Nothing
 * for a thing in no room that is arranged on its location's map, or while that map isn't in.
 *
 * It asks for the room itself, not map/scope.ts: that brings the map's layout, which the precache
 * has no room for.
 */
import { useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import type { ThingRow } from '@/api/inventory/types';
import { useLocationMap } from '@/api/map/queries';
import { isArranged } from '@/components/home/plan-geometry';
import { MapIcon } from '@/components/icons';
import { loadExcerpt } from '@/components/places/map-excerpt';
import { addressOf } from '@/lib/address';

export function MapHint({
  thing: { id, locationId, path },
  onOpen,
}: {
  thing: Pick<ThingRow, 'id' | 'locationId' | 'path'>;
  onOpen?: (() => void) | undefined;
}) {
  const { t } = useLingui();
  const places = path.filter((s) => s.kind === 'place');
  const place = places.at(-1);
  const map = useLocationMap(locationId, !!place && !place.isUnplaced).data;
  const drawn = map?.rooms.some((r) => isArranged(r) && places.some((s) => s.id === r.id));
  if (!place || !drawn) return null;
  // In a box, however deep: the one standing in that place, which has the card there.
  const box = path.find((s) => s.kind === 'container');
  return (
    <Link
      to="/p/$id"
      params={{ id: addressOf(place) }}
      search={{ locate: box?.id ?? id }}
      onClick={() => {
        // Now, so the map is there before the page scrolls to the box.
        void loadExcerpt();
        onOpen?.();
      }}
      aria-label={t`Show on the map`}
      className="me-2 grid size-11 shrink-0 place-items-center rounded-lg text-ink-2 outline-none hover:bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-info"
    >
      <MapIcon aria-hidden="true" className="size-5" />
    </Link>
  );
}
