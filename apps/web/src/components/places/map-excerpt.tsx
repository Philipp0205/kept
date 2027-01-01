/**
 * The location map on top of a location's or a place's page on a phone, over the cards of what is
 * there: which room you are in, what stands around you, each a tap away. Beside it, the way to the
 * 3D map of the same page; that link alone where nobody arranged a room.
 *
 * What it draws is loaded on demand (vite.config.ts ON_DEMAND_ENTRIES: map/excerpt.tsx): the
 * furniture's footprints come from the map's shapes, which the precache has no room for, and the
 * map needs a connection anyway. Offline before that, the link and the cards.
 */
import { Trans } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { type ComponentType, lazy, type ReactNode, Suspense } from 'react';
import { useLocationMap } from '@/api/map/queries';
import type { MapView } from '@/api/map/types';
import { isArranged } from '@/components/home/plan-geometry';
import { MapIcon } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { MapScope } from '@/map/scope';

export type ExcerptProps = {
  locationId: string;
  /** The location's. */
  name: string;
  scope?: MapScope;
  /** A thing or box the page was opened to show. */
  locate?: string | undefined;
  map: MapView;
  /** To the 3D map, beside the plan. */
  link: ReactNode;
  /** The same where there is no plan to draw. */
  alone: ReactNode;
};

const LinkAlone = ({ alone }: ExcerptProps) => alone;
export const loadExcerpt = (): Promise<{ default: ComponentType<ExcerptProps> }> =>
  import('@/map/excerpt').catch(() => ({ default: LinkAlone }));
const Excerpt = lazy(loadExcerpt);

/** To this page's own map, a step Back returns from: the rest of the address stays. */
function MapLink({ className }: { className: string }) {
  return (
    <Link
      to="."
      search={(prev: Record<string, unknown>) => ({ ...prev, view: 'map' })}
      className={cn(
        'min-h-11 items-center justify-center rounded-lg border border-line bg-surface font-semibold text-ink leading-tight outline-none hover:bg-sunken focus-visible:outline-2 focus-visible:outline-info',
        className,
      )}
    >
      <MapIcon aria-hidden="true" className="size-5 shrink-0" />
      <Trans>3D map</Trans>
    </Link>
  );
}

/** `scope`: the place whose page it is on; without one, the location's own page. `locate`: a thing
 * or box in it, whose furniture is marked. */
export function PlaceMapExcerpt(props: {
  locationId: string;
  name: string;
  scope?: MapScope;
  locate?: string | undefined;
}) {
  const { data: map, isLoading } = useLocationMap(props.locationId);
  if (isLoading) return null;
  const alone = <MapLink className="inline-flex gap-2 justify-self-start px-3.5 text-[13.5px]" />;
  if (!map?.rooms.some(isArranged)) return alone;
  return (
    <Suspense fallback={null}>
      <Excerpt
        {...props}
        map={map}
        link={
          <MapLink className="flex w-18 shrink-0 flex-col gap-1 px-1 py-1.5 text-center text-[12.5px]" />
        }
        alone={alone}
      />
    </Suspense>
  );
}
