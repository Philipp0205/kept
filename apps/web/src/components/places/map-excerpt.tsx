/**
 * The location map on top of a location's or a place's page on a phone, over the cards of what is
 * there: which room you are in, what stands around you, each a tap away. Nothing where nobody
 * arranged a room.
 *
 * What it draws is loaded on demand (vite.config.ts ON_DEMAND_ENTRIES: map/excerpt.tsx): the
 * furniture's footprints come from the map's shapes, which the precache has no room for, and the
 * map needs a connection anyway. Offline before that, the cards alone.
 */
import { lazy, Suspense } from 'react';
import { useLocationMap } from '@/api/map/queries';
import { isArranged } from '@/components/home/plan-geometry';
import type { MapScope } from '@/map/scope';

export const loadExcerpt = () => import('@/map/excerpt').catch(() => ({ default: () => null }));
const Excerpt = lazy(loadExcerpt);

/** `scope`: the place whose page it is on; without one, the location's own page. `locate`: a thing
 * or box in it, whose furniture is marked. */
export function PlaceMapExcerpt(props: {
  locationId: string;
  name: string;
  scope?: MapScope;
  locate?: string | undefined;
}) {
  const map = useLocationMap(props.locationId).data;
  if (!map?.rooms.some(isArranged)) return null;
  return (
    <Suspense fallback={null}>
      <Excerpt {...props} map={map} />
    </Suspense>
  );
}
