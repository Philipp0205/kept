/**
 * The 3D picture over the plan on top of a phone's location and place pages (excerpt.tsx): the room
 * you are in, or the floor, with the camera on the furniture, compartment or box the page is about.
 * It is only looked at and tapped, and never holds up a finger that scrolls the page.
 *
 * Loaded on demand with three.js and the map's engine (vite.config.ts ON_DEMAND_ENTRIES), which
 * outlives this component from page to page (excerpt-host.ts). The plan under it stays for screen
 * readers and the Tab key, and shows while one of its links has the keyboard's focus.
 */
import { useNavigate } from '@tanstack/react-router';
import { useLayoutEffect, useRef } from 'react';
import type { MapView } from '@/api/map/types';
import { isArranged } from '@/components/home/plan-geometry';
import { addressOf } from '@/lib/address';
import type { Sel } from './engine/engine';
import { attach, isHosting, show } from './excerpt-host';
import { excerptAim } from './focus';
import { type Plan, planOf } from './layout';
import type { MapScope, ScopeAt } from './scope';

/** Each answer's plan, so a page showing the same map again doesn't build its scene again. */
const plans = new WeakMap<MapView, Plan>();
function planFor(map: MapView): Plan {
  let plan = plans.get(map);
  if (!plan) {
    const all = planOf(map, { noFloor: '', location: '' });
    // As on the 2D plan, only the rooms somebody arranged.
    const arranged = new Set(map.rooms.filter(isArranged).map((r) => r.id));
    plan = {
      levels: all.levels,
      rooms: all.rooms.filter((r) => arranged.has(r.id)),
      items: all.items.filter((i) => arranged.has(i.roomId)),
    };
    plans.set(map, plan);
  }
  return plan;
}

export type Excerpt3dProps = {
  locationId: string;
  map: MapView;
  /** Where the page is on the map. */
  at: Exclude<ScopeAt, { at: 'off' }>;
  scope: MapScope | undefined;
  locate: string | undefined;
  onReady: () => void;
  /** It can't draw, or not any more: the plan is the picture. */
  onFail: () => void;
};

export default function Excerpt3d(props: Excerpt3dProps) {
  const { locationId, map, at, scope, locate } = props;
  const navigate = useNavigate();
  const slot = useRef<HTMLDivElement>(null);
  const plan = planFor(map);
  const aim = excerptAim(plan, map.things, at, scope?.path, locate);

  const open = ({ type, id }: Sel) => {
    if (id === scope?.placeId) return;
    const node = type === 'item' ? map.nodes.find((n) => n.id === id) : undefined;
    const row = node ?? map.rooms.find((r) => r.id === id);
    if (!row) return;
    void navigate({
      to: node?.subject === 'thing' ? '/t/$id' : '/p/$id',
      params: { id: addressOf(row) },
    });
  };
  // The map outlives this render: it starts from, and calls, the latest of each.
  const latest = useRef({ plan, aim, open, props });
  latest.current = { plan, aim, open, props };

  useLayoutEffect(() => {
    const el = slot.current;
    if (!el) return;
    let leave: (() => void) | undefined;
    const start = () => {
      const now = latest.current;
      try {
        leave = attach(el, locationId, now.plan, now.aim, {
          onTap: (sel) => latest.current.open(sel),
          onLost: () => latest.current.props.onFail(),
        });
        now.props.onReady();
      } catch (e) {
        console.warn(e);
        now.props.onFail();
      }
    };
    let frame = 0;
    let timer: number | undefined;
    if (isHosting(locationId)) start();
    // The first time, after the page has painted: starting WebGL can take a while (map-view.tsx).
    else
      frame = requestAnimationFrame(() => {
        timer = window.setTimeout(start, 0);
      });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      leave?.();
    };
  }, [locationId]);

  // After the one above, so a page's first look flies there from the last page's.
  useLayoutEffect(() => show(locationId, plan, aim));

  return (
    <div
      ref={slot}
      aria-hidden="true"
      data-map-3d=""
      className="absolute inset-0 overflow-clip rounded-lg group-has-[a:focus-visible]/excerpt:invisible"
    />
  );
}
