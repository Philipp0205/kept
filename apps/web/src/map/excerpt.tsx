/**
 * What components/places/map-excerpt.tsx loads: one floor of the location map, small. On the
 * location's page the floors take turns; on a place's page it is that place's floor, or its room
 * close up, marked and with its furniture drawn; only the link to the 3D map when its room isn't
 * arranged. That link is beside the plan, so it takes no height of its own, small or not.
 *
 * It stays under the top bar while the cards scroll, and shrinks once they are under it. From one
 * page to the next it zooms from what the last one showed.
 *
 * Unless that is turned off on this device, the same in 3D goes over the plan (excerpt-3d.tsx, a
 * chunk of its own): the plan is the picture until it is here, and wherever it can't be.
 */
import { mToCm } from '@kept/shared';
import { useLingui } from '@lingui/react/macro';
import {
  type ComponentType,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { MapView } from '@/api/map/types';
import { FloorSwitch, keyOf, Plan, type PlanItem } from '@/components/home/plan';
import {
  type ArrangedRoom,
  between,
  boundsOf,
  floorsOf,
  frameOf,
  type PlanRect,
  rectInRoom,
  roomFrameOf,
  sameRect,
} from '@/components/home/plan-geometry';
import { usePlaceTree } from '@/components/places/api';
import type { ExcerptProps } from '@/components/places/map-excerpt';
import { useMediaQuery } from '@/lib/media';
import { useMapExcerpt3d } from '@/lib/prefs';
import type { Excerpt3dProps } from './excerpt-3d';
import { fp, levelKeyOf, modelOf } from './layout';
import { type ScopeAt, scopeOn } from './scope';

/** The tallest the plan gets, in pixels: about 200 with the card around it. */
const MAX_HEIGHT = 184;
/** The same once the page is scrolled. */
const COMPACT_HEIGHT = 100;
/** The card's padding and border, both sides, in pixels. */
const CARD_INSET = 18;
/** The link beside the plan (w-18) and the gap between them (gap-2), in pixels. */
const LINK_INSET = 80;
const ZOOM_MS = 300;

/** The places arranged in a room, each on its own footprint. */
const furnitureOf = (map: MapView, room: ArrangedRoom): PlanItem[] =>
  map.nodes.flatMap((node) => {
    if (node.roomId !== room.id || node.subject !== 'place' || !node.layout) return [];
    const { x, z, rot } = node.layout;
    const { w, d } = fp({ model: modelOf(node), rot });
    return [{ node, rect: rectInRoom(room.layout, { x, z, w: mToCm(w), d: mToCm(d) }) }];
  });

type Shown = {
  rooms: ArrangedRoom[];
  items?: PlanItem[];
  currentId?: string | null;
  withinId?: string;
};

/** The furniture drawn in the room that holds a thing or a box, however deep; null when none does. */
function holderOf(map: MapView, items: PlanItem[], id: string): string | null {
  const parents = new Map([...map.things, ...map.nodes].map((x) => [x.id, x.parentId]));
  let at: string | undefined = id;
  for (let i = 0; at && i < 50; i++) {
    const here = at;
    if (items.some(({ node }) => node.id === here)) return here;
    at = parents.get(here);
  }
  return null;
}

/** What a place's page shows of the map; null when the place isn't on an arranged part of it. On a
 * room's page `locate` marks the furniture holding it. */
function shownFor(map: MapView, on: ScopeAt, locate: string | undefined): Shown | null {
  if (on.at === 'off') return null;
  const rooms = floorsOf(map).find((f) => levelKeyOf(f.id) === on.levelKey)?.arranged ?? [];
  if (on.at === 'floor') return rooms.length > 0 ? { rooms } : null;
  const room = rooms.find((r) => r.id === on.roomId);
  if (!room) return null;
  const items = furnitureOf(map, room);
  if (on.at === 'room') {
    const holder = locate ? holderOf(map, items, locate) : null;
    return holder
      ? { rooms, items, currentId: holder, withinId: room.id }
      : { rooms, items, currentId: room.id };
  }
  const currentId = on.at === 'node' ? on.nodeId : on.holderId;
  return { rooms, items, currentId, withinId: room.id };
}

/** The room you are in, or the whole floor. */
function frameFor({ rooms, currentId, withinId }: Shown): PlanRect | null {
  const bounds = boundsOf(rooms.map((r) => r.layout));
  if (!bounds) return null;
  const floor = frameOf(bounds);
  const room = rooms.find((r) => r.id === (withinId ?? currentId));
  return room ? roomFrameOf(room.layout, floor) : floor;
}

/** What the last excerpt showed. Every page mounts its own, and the next one zooms from here. */
let last: { locationId: string; frame: PlanRect } | null = null;
const lastIn = (locationId: string) => (last?.locationId === locationId ? last.frame : null);

/** The frame to draw now, on its way to `target`. */
function useZoom(locationId: string, target: PlanRect): PlanRect {
  const still = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [frame, setFrame] = useState(() => lastIn(locationId) ?? target);
  const { x, z, w, d } = target;
  useEffect(() => {
    const to = { x, z, w, d };
    const from = lastIn(locationId) ?? to;
    const show = (next: PlanRect) => {
      last = { locationId, frame: next };
      setFrame(next);
    };
    if (still || sameRect(from, to)) {
      show(to);
      return;
    }
    let start: number | undefined;
    let request = requestAnimationFrame(function step(now) {
      start ??= now;
      const t = Math.min(1, (now - start) / ZOOM_MS);
      show(t < 1 ? between(from, to, 1 - (1 - t) ** 3) : to);
      if (t < 1) request = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(request);
  }, [locationId, still, x, z, w, d]);
  return still ? target : frame;
}

/** Whether the excerpt is small, and how tall the top bar over it is: a long title wraps in it. It
 * shrinks once the cards are under all of the part that goes, and grows when none are under it. */
function useStuck(ref: RefObject<HTMLElement | null>) {
  const [compact, setCompact] = useState(false);
  const [top, setTop] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const bar = el.closest('[data-slot="page-body"]')?.previousElementSibling;
    const sync = () => {
      const barHeight = Math.floor(bar?.getBoundingClientRect().height ?? 0);
      const next = el.nextElementSibling;
      const nextTop = next instanceof HTMLElement ? next.offsetTop : 0;
      const under = window.scrollY - (nextTop - el.offsetHeight - barHeight);
      setTop(barHeight);
      setCompact((was) => under >= (was ? 1 : MAX_HEIGHT - COMPACT_HEIGHT));
    };
    sync();
    window.addEventListener('scroll', sync, { passive: true });
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sync);
    if (bar) resized?.observe(bar);
    return () => {
      window.removeEventListener('scroll', sync);
      resized?.disconnect();
    };
  }, [ref]);
  return { compact, top };
}

/** Whether this browser draws WebGL, asked once; the context it takes to ask is given back. */
let webgl: boolean | undefined;
function drawsWebgl(): boolean {
  if (typeof WebGL2RenderingContext === 'undefined') return false;
  if (webgl === undefined) {
    const gl = document.createElement('canvas').getContext('webgl2');
    webgl = gl !== null;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return webgl;
}

/** The 3D picture once it was loaded: the next page has it from its first draw. */
let loaded: ComponentType<Excerpt3dProps> | null = null;

/** The 3D picture, null while it loads; `wanted` is false where the plan is the picture. A page
 * that couldn't load or draw it leaves the next one to try again. */
function usePicture() {
  const on = useMapExcerpt3d();
  const [failed, setFailed] = useState(false);
  const [Picture, setPicture] = useState(() => loaded);
  const wanted = on && !failed && drawsWebgl();
  useEffect(() => {
    if (!wanted || Picture) return;
    let gone = false;
    import('./excerpt-3d').then(
      (m) => {
        loaded = m.default;
        if (!gone) setPicture(() => m.default);
      },
      () => {
        if (!gone) setFailed(true);
      },
    );
    return () => {
      gone = true;
    };
  }, [wanted, Picture]);
  return { wanted, Picture: wanted ? Picture : null, fail: () => setFailed(true) };
}

export default function MapExcerpt({
  locationId,
  name,
  scope,
  locate,
  map,
  link,
  alone,
}: ExcerptProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const floors = scope ? [] : floorsOf(map).filter((f) => f.arranged.length > 0);
  const floor = floors.find((f) => keyOf(f) === picked) ?? floors[0];
  const at: ScopeAt = scope
    ? scopeOn(map, scope)
    : floor
      ? { at: 'floor', levelKey: keyOf(floor) }
      : { at: 'off' };
  const shown = shownFor(map, at, locate);
  const target = shown && frameFor(shown);
  if (!target || at.at === 'off') return alone;
  return (
    <StickyPlan
      locationId={locationId}
      name={name}
      shown={shown}
      target={target}
      link={link}
      in3d={{ map, at, scope, locate }}
    >
      {floor && floors.length > 1 ? (
        <FloorSwitch floors={floors} floor={floor} onChange={setPicked} />
      ) : null}
    </StickyPlan>
  );
}

/** The card with the plan in it. The space it takes on the page stays that of its full height, so
 * shrinking it moves nothing and can't scroll the page back over the line it shrinks at. */
function StickyPlan({
  locationId,
  name,
  shown,
  target,
  link,
  in3d,
  children,
}: {
  locationId: string;
  name: string;
  shown: Shown;
  target: PlanRect;
  /** Beside the plan. */
  link: ReactNode;
  /** What the 3D picture shows. */
  in3d: Pick<Excerpt3dProps, 'map' | 'at' | 'scope' | 'locate'>;
  /** Over the plan. */
  children: ReactNode;
}) {
  const { t } = useLingui();
  const places = usePlaceTree(locationId).data?.places ?? [];
  const ref = useRef<HTMLElement>(null);
  const { compact, top } = useStuck(ref);
  const frame = useZoom(locationId, target);
  const { wanted, Picture, fail } = usePicture();
  const [drawn, setDrawn] = useState(false);
  // In 3D every page has the same height, from before it is here, so that its arrival moves nothing.
  const heightAt = (max: number) =>
    wanted
      ? `${max}px`
      : `min(${max}px, calc((100cqw - ${CARD_INSET + LINK_INSET}px) * ${target.d / target.w}))`;
  const height = heightAt(compact ? COMPACT_HEIGHT : MAX_HEIGHT);
  return (
    <nav
      ref={ref}
      aria-label={t`Map of ${name}`}
      data-map-excerpt=""
      data-picture={Picture && drawn ? '3d' : '2d'}
      data-compact={compact || undefined}
      data-zooming={!sameRect(frame, target) || undefined}
      className="top-bar-tabs pointer-events-none sticky top-14 z-10 -my-2 grid min-w-0 [container-type:inline-size]"
      style={top ? { top } : undefined}
    >
      <div
        className="pointer-events-auto min-w-0 bg-paper py-2 transition-[margin] duration-200 ease-out motion-reduce:transition-none"
        style={{ marginBlockEnd: `calc(${heightAt(MAX_HEIGHT)} - ${height})` }}
      >
        <div className="grid min-w-0 gap-2 rounded-xl border border-line bg-surface p-2">
          {children}
          <div className="flex min-w-0 items-center gap-2">
            <div
              className="group/excerpt relative grid min-w-0 flex-1 place-items-center overflow-clip transition-[height] duration-200 ease-out [container-type:size] motion-reduce:transition-none"
              style={{ height }}
            >
              <Plan {...shown} places={places} frame={frame} />
              {Picture ? (
                <Picture
                  {...in3d}
                  locationId={locationId}
                  onReady={() => setDrawn(true)}
                  onFail={fail}
                />
              ) : null}
            </div>
            {link}
          </div>
        </div>
      </div>
    </nav>
  );
}
