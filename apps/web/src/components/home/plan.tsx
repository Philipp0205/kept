/**
 * One floor of the location map (D237) drawn from above, each room a link to its place: Home's
 * floor plan (floor-plan.tsx), and the excerpt on top of a location's and a place's page on a
 * phone (places/map-excerpt.tsx), which also says where you are and draws the room's furniture.
 *
 * The walls are an SVG; the links lie over it as HTML, so their text keeps its size and wraps. A
 * plan is a picture of the flat, so it isn't mirrored right to left.
 */
import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { createLink } from '@tanstack/react-router';
import type { ComponentProps, CSSProperties } from 'react';
import type { PlaceNode } from '@/api/inventory/types';
import type { MapNodeView } from '@/api/map/types';
import { holdsOf } from '@/components/places/api';
import { usePlaceName } from '@/components/places/labels';
import { Segmented } from '@/components/ui/segmented';
import { addressOf } from '@/lib/address';
import { sep } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  type ArrangedRoom,
  boundsOf,
  fitsIn,
  frameOf,
  overlaps,
  type PlanFloor,
  type PlanRect,
  placeIn,
} from './plan-geometry';

/** The no-floor level's key in the switch. */
const NO_FLOOR = '_';
export const keyOf = (floor: PlanFloor) => floor.id ?? NO_FLOOR;

/** Which floor is drawn. */
export function FloorSwitch({
  floors,
  floor,
  onChange,
}: {
  floors: readonly PlanFloor[];
  floor: PlanFloor;
  onChange: (key: string) => void;
}) {
  const { t } = useLingui();
  return (
    <Segmented
      aria-label={t`Floor`}
      value={keyOf(floor)}
      onChange={onChange}
      options={floors.map((f) => ({
        id: keyOf(f),
        label: f.id === null ? t`Not on a floor` : (f.name ?? ''),
      }))}
    />
  );
}

/** Furniture on the plan, where it stands on the floor. */
export type PlanItem = { node: MapNodeView; rect: PlanRect };

/** How large it is drawn: the whole floor, at most `maxHeight` pixels tall (a long, narrow flat is
 * drawn narrower instead), or the part of it in `frame`, as large as fits the size container
 * around it. The plan's own box clips what is past the frame, the links too: the container can be
 * wider than the plan. */
type PlanSize = { maxHeight: number; frame?: never } | { frame: PlanRect; maxHeight?: never };

/** One floor's arranged rooms; nothing where it has none. */
export function Plan({
  rooms,
  places,
  maxHeight,
  frame: part,
  items = [],
  currentId = null,
  withinId = null,
}: PlanSize & {
  rooms: ArrangedRoom[];
  places: PlaceNode[];
  items?: PlanItem[];
  /** The room or furniture you are at. */
  currentId?: string | null;
  /** The room around the furniture you are at. */
  withinId?: string | null;
}) {
  const bounds = boundsOf(rooms.map((r) => r.layout));
  if (!bounds) return null;
  const frame = part ?? frameOf(bounds);
  const ratio = frame.w / frame.d;
  const width = part
    ? `min(100cqw, ${ratio * 100}cqh)`
    : `min(100%, ${Math.round(maxHeight * ratio)}px)`;
  const marked = (id: string) => id === currentId || id === withinId;
  // Outdoors first, so a wall it shares with a room is drawn solid; the room you are in last.
  const drawn = [...rooms].sort(
    (a, b) =>
      Number(marked(a.id)) - Number(marked(b.id)) ||
      Number(a.layout.kind === 'room') - Number(b.layout.kind === 'room'),
  );
  // The largest first, so what stands on or against it can still be tapped.
  const furniture = [...items].sort((a, b) => b.rect.w * b.rect.d - a.rect.w * a.rect.d);
  return (
    <div
      dir="ltr"
      data-plan=""
      className={cn('relative mx-auto', part && 'overflow-clip')}
      style={{ aspectRatio: ratio, width }}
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
            style={{
              ...(r.kind === 'room' ? INDOORS : OUTDOORS),
              ...(id === currentId ? HERE : id === withinId ? AROUND : {}),
            }}
          />
        ))}
        {furniture.map(({ node, rect: r }) => (
          <rect
            key={node.id}
            x={r.x}
            y={r.z}
            width={r.w}
            height={r.d}
            data-kind="furniture"
            vectorEffect="non-scaling-stroke"
            style={node.id === currentId ? FURNITURE_HERE : FURNITURE}
          />
        ))}
      </svg>
      {rooms.map((room) => (
        <RoomLink
          key={room.id}
          room={room}
          holds={holdsOf(places, room.id)}
          at={placeIn(frame, room.layout)}
          current={room.id === currentId}
          away={!overlaps(frame, room.layout)}
          labelled={marked(room.id) || fitsIn(frame, room.layout)}
        />
      ))}
      {furniture.map(({ node, rect }) => (
        <FurnitureLink
          key={node.id}
          node={node}
          at={placeIn(frame, rect)}
          current={node.id === currentId}
        />
      ))}
    </div>
  );
}

const INDOORS: CSSProperties = { fill: 'var(--paper)', stroke: 'var(--ink-2)', strokeWidth: 2 };
const OUTDOORS: CSSProperties = {
  fill: 'color-mix(in srgb, var(--ok) 8%, var(--surface))',
  stroke: 'var(--ink-3)',
  strokeWidth: 1.5,
  strokeDasharray: '5 4',
};
const HERE: CSSProperties = {
  fill: 'color-mix(in srgb, var(--info) 16%, var(--paper))',
  stroke: 'var(--info)',
  strokeWidth: 3,
};
const AROUND: CSSProperties = { fill: 'color-mix(in srgb, var(--info) 10%, var(--paper))' };
const FURNITURE: CSSProperties = {
  fill: 'var(--sunken)',
  stroke: 'var(--ink-3)',
  strokeWidth: 1,
};
const FURNITURE_HERE: CSSProperties = {
  fill: 'color-mix(in srgb, var(--info) 45%, var(--paper))',
  stroke: 'var(--info)',
  strokeWidth: 2.5,
};

/** A link on the plan. The router calls a link to the page it is on the current `page`; on a plan
 * it is the current `location`, as is the furniture around the place you are at. */
const PlanLink = createLink(({ current, ...props }: ComponentProps<'a'> & { current: boolean }) => (
  <a
    {...props}
    {...(current ? { 'data-current': 'true', 'aria-current': 'location' as const } : {})}
  />
));

/** A room on the plan: its name, and its boxes or else its things. A room too small for both
 * keeps the name; the link's own name always has both. */
function RoomLink({
  room,
  holds,
  at,
  current,
  away,
  labelled,
}: {
  room: ArrangedRoom;
  /** Null while the place tree loads, and then there is no count. */
  holds: ReturnType<typeof holdsOf>;
  at: PlanRect;
  current: boolean;
  /** Outside the frame, so clipped: the Tab key passes it by. */
  away: boolean;
  /** Whether its name and count are written on it: not where the frame would cut them. */
  labelled: boolean;
}) {
  const { t } = useLingui();
  const name = usePlaceName()(room);
  const count = !holds
    ? null
    : holds.boxes > 0
      ? t({
          message: plural(holds.boxes, { one: '# box', other: '# boxes' }),
          context: 'in a place',
        })
      : plural(holds.things, { one: '# thing', other: '# things' });
  return (
    <PlanLink
      to="/p/$id"
      params={{ id: addressOf(room) }}
      current={current}
      tabIndex={away ? -1 : undefined}
      aria-label={count ? `${name}${sep()}${count}` : name}
      className="absolute flex flex-col items-center overflow-hidden px-0.5 py-1 text-center text-ink leading-tight outline-none [container-type:size] [justify-content:safe_center] hover:bg-sunken/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-info"
      style={{
        insetInlineStart: `${at.x}%`,
        top: `${at.z}%`,
        width: `${at.w}%`,
        height: `${at.d}%`,
      }}
    >
      {labelled ? (
        <bdi className="max-w-full font-semibold text-[12.5px] hyphens-auto [overflow-wrap:anywhere] [@container(max-width:64px)]:text-[11px]">
          {name}
        </bdi>
      ) : null}
      {labelled && count ? (
        <bdi className="max-w-full text-[11.5px] text-ink-2 tabular-nums [@container(max-height:44px)]:hidden [@container(max-width:52px)]:hidden">
          {count}
        </bdi>
      ) : null}
    </PlanLink>
  );
}

/** Furniture in its room: too small for words, so its name is the link's own, and never smaller to
 * tap than 24 px, about its middle. */
function FurnitureLink({
  node,
  at,
  current,
}: {
  node: MapNodeView;
  at: PlanRect;
  current: boolean;
}) {
  return (
    <PlanLink
      to="/p/$id"
      params={{ id: addressOf(node) }}
      current={current}
      aria-label={node.name}
      className="absolute min-h-6 min-w-6 -translate-x-1/2 -translate-y-1/2 rounded-sm outline-none hover:bg-ink/10 focus-visible:outline-2 focus-visible:outline-info"
      style={{
        insetInlineStart: `${at.x + at.w / 2}%`,
        top: `${at.z + at.d / 2}%`,
        width: `${at.w}%`,
        height: `${at.d}%`,
      }}
    />
  );
}
