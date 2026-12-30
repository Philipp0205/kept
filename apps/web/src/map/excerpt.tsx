/**
 * What components/places/map-excerpt.tsx loads: one floor of the location map, small. On the
 * location's page the floors take turns; on a place's page it is that place's floor, with its room
 * marked and the room's furniture drawn, or nothing when its room isn't arranged.
 */
import { mToCm } from '@kept/shared';
import { useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import type { MapView } from '@/api/map/types';
import { FloorSwitch, keyOf, Plan, type PlanItem } from '@/components/home/plan';
import { type ArrangedRoom, floorsOf, rectInRoom } from '@/components/home/plan-geometry';
import { usePlaceTree } from '@/components/places/api';
import { fp, levelKeyOf, modelOf } from './layout';
import { type MapScope, scopeOn } from './scope';

/** The tallest the plan gets, in pixels: about 200 with the card around it. */
const MAX_HEIGHT = 184;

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

/** What a place's page shows of the map; null when the place isn't on an arranged part of it. */
function shownFor(map: MapView, scope: MapScope): Shown | null {
  const on = scopeOn(map, scope);
  if (on.at === 'off') return null;
  const rooms = floorsOf(map).find((f) => levelKeyOf(f.id) === on.levelKey)?.arranged ?? [];
  if (on.at === 'floor') return rooms.length > 0 ? { rooms } : null;
  const room = rooms.find((r) => r.id === on.roomId);
  if (!room) return null;
  const items = furnitureOf(map, room);
  if (on.at === 'room') return { rooms, items, currentId: room.id };
  const currentId = on.at === 'node' ? on.nodeId : on.holderId;
  return { rooms, items, currentId, withinId: room.id };
}

export default function MapExcerpt({
  locationId,
  name,
  scope,
  map,
}: {
  locationId: string;
  /** The location's. */
  name: string;
  scope?: MapScope;
  map: MapView;
}) {
  const { t } = useLingui();
  const places = usePlaceTree(locationId).data?.places ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const floors = scope ? [] : floorsOf(map).filter((f) => f.arranged.length > 0);
  const floor = floors.find((f) => keyOf(f) === picked) ?? floors[0];
  const shown = scope ? shownFor(map, scope) : floor ? { rooms: floor.arranged } : null;
  if (!shown) return null;
  return (
    <nav
      aria-label={t`Map of ${name}`}
      data-map-excerpt=""
      className="grid min-w-0 gap-2 rounded-xl border border-line bg-surface p-2"
    >
      {floor && floors.length > 1 ? (
        <FloorSwitch floors={floors} floor={floor} onChange={setPicked} />
      ) : null}
      <Plan {...shown} places={places} maxHeight={MAX_HEIGHT} />
    </nav>
  );
}
