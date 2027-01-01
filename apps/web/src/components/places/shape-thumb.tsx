/**
 * A walk card's picture where there is no photo and nobody chose an icon (walk.tsx): the shape the
 * place or box has on the location map, from the shape picker's sprite, so a fridge and a shelf
 * don't look the same.
 *
 * Loaded on demand (vite.config.ts ON_DEMAND_ENTRIES): guessing a shape takes the map's catalogue,
 * which the precache has no room for. Nothing here imports the map itself (map/*.tsx, map.css,
 * layout.ts), which is far bigger. The sprite is kept once fetched (sw.ts); until it has loaded, and
 * offline when it never has, the card shows its icon.
 */
import {
  BOOKCASE,
  baseModel,
  CUBE_GRID,
  type GuessInput,
  guessModel,
  isMapModel,
  type MapShapeKey,
  sizedKey,
} from '@kept/shared';
import { type ReactNode, useEffect, useState } from 'react';
import type { MapNodeView, MapRack } from '@/api/map/types';
import spriteUrl from '@/map/thumbs/shapes.webp?url';
import { THUMB_CELLS, THUMB_COLS } from '@/map/thumbs/sprite';

/** Pixels square: inside a 2:1 picture on a card half a phone wide. */
const SIZE = 72;

// The next three are map/layout.ts's rackModel, furnitureModel and modelOf: keep them in step.
const rackModel = (rack: Pick<MapRack, 'units' | 'mount'>): MapShapeKey =>
  rack.mount === 'wall'
    ? rack.units <= 6
      ? 'rack_wall_6u'
      : 'rack_wall_12u'
    : rack.units <= 24
      ? 'rack_24u'
      : 'rack_42u';

function furnitureModel(grid: NonNullable<MapNodeView['grid']>): MapShapeKey | null {
  if (grid.kind === 'grid') {
    if (grid.columns > CUBE_GRID.max || grid.rows > CUBE_GRID.max) return null;
    return sizedKey({ base: 'cube_grid', across: grid.columns, up: grid.rows });
  }
  if (grid.kind === 'levels') {
    if (grid.rows > BOOKCASE.levels[1]) return null;
    return sizedKey({ base: 'bookcase', ...BOOKCASE.start, levels: grid.rows });
  }
  return 'drawers';
}

/** The map's guess, and a dishwasher, which guessModel has no word for (it keeps its words so that
 * nothing already drawn on a map changes shape): only where it found nothing better than a place's
 * shelf or spot. */
function guess(of: GuessInput): MapShapeKey {
  const model = guessModel(of);
  const vague = of.subject === 'place' && (model === 'metal_shelf' || model === 'zone');
  return vague && /\bdishwasher\b/i.test(of.name ?? '') ? 'dishwasher' : model;
}

/** The shape picked on the map, else its furniture's, else a guess; only a guess, from `of`, for
 * what isn't on the map or while the map hasn't loaded. */
function shapeOf(of: GuessInput, node: MapNodeView | undefined): MapShapeKey {
  if (!node) return guess(of);
  if (node.layout?.model && isMapModel(node.layout.model)) return node.layout.model;
  return (
    (node.rack ? rackModel(node.rack) : null) ??
    (node.grid ? furnitureModel(node.grid) : null) ??
    guess(node)
  );
}

let loaded = false;
let loading: Promise<boolean> | null = null;

/** Whether the sprite can be drawn: asked once for every card, and again by a later card when it
 * couldn't load (the connection may be back). */
function loadSprite(): Promise<boolean> {
  loading ??= new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      loaded = true;
      resolve(true);
    };
    img.onerror = () => {
      loading = null;
      resolve(false);
    };
    img.src = spriteUrl;
  });
  return loading;
}

function useSprite(): boolean {
  const [ready, setReady] = useState(loaded);
  useEffect(() => {
    if (ready) return;
    let on = true;
    void loadSprite().then((ok) => {
      if (on && ok) setReady(true);
    });
    return () => {
      on = false;
    };
  }, [ready]);
  return ready;
}

export default function ShapeThumb({
  of,
  node,
  icon,
}: {
  /** What a shape is guessed from. */
  of: GuessInput;
  /** It on the location map, when it is there. */
  node: MapNodeView | undefined;
  /** What stands in until the sprite has loaded. */
  icon: ReactNode;
}) {
  const ready = useSprite();
  if (!ready) return icon;
  const shape = baseModel(shapeOf(of, node));
  const cell = THUMB_CELLS[shape];
  return (
    <span
      aria-hidden="true"
      data-shape={shape}
      // The plate of map.css's .kshape-thumb: dark gadgets on a dark page would vanish.
      className="block flex-none rounded-lg bg-[light-dark(var(--sunken),#77726a)] bg-no-repeat"
      style={{
        width: SIZE,
        height: SIZE,
        backgroundImage: `url(${spriteUrl})`,
        backgroundSize: `${THUMB_COLS * SIZE}px auto`,
        backgroundPosition: `${-(cell % THUMB_COLS) * SIZE}px ${-Math.floor(cell / THUMB_COLS) * SIZE}px`,
      }}
    />
  );
}
