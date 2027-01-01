/**
 * The map's engine as a small picture in a page (compact), and how the full map frames and picks a
 * compartment. jsdom draws no WebGL, so the renderer is a stand-in that keeps what it was asked to
 * draw; the scene, the camera and the picking are three.js's own.
 */
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapCompartment } from '@/api/map/types';
import { compartmentBoxes } from '../compartments';
import type { Item, Plan } from '../layout';
import { type EngineEvents, MapEngine } from './engine';

const { renderers } = vi.hoisted(() => ({
  renderers: [] as {
    ratio: number;
    shadowMap: { enabled: boolean };
    draws: number;
    sizes: [number, number][];
    camera: unknown;
    scene: unknown;
    lost: boolean;
  }[],
}));
vi.mock('three', async (original) => {
  const three = await original<typeof THREE>();
  class WebGLRenderer {
    ratio = 0;
    shadowMap = { enabled: false, type: 0 };
    info = { render: {} };
    draws = 0;
    sizes: [number, number][] = [];
    camera: unknown = null;
    scene: unknown = null;
    lost = false;
    constructor() {
      renderers.push(this);
    }
    setPixelRatio(n: number) {
      this.ratio = n;
    }
    setSize(w: number, h: number) {
      this.sizes.push([w, h]);
    }
    render(scene: THREE.Scene, camera: THREE.Camera) {
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
      this.scene = scene;
      this.camera = camera;
      this.draws++;
    }
    dispose() {}
    forceContextLoss() {
      this.lost = true;
    }
  }
  class PMREMGenerator {
    fromScene = () => ({ texture: null });
    dispose() {}
  }
  return { ...three, WebGLRenderer, PMREMGenerator };
});

/** The real models' files, which arrive when a test says so. */
const models = vi.hoisted(() => {
  let arrive = () => {};
  const loaded = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  const state = {
    ready: false,
    loaded,
    arrive() {
      state.ready = true;
      arrive();
    },
  };
  return state;
});
vi.mock('./models', async (original) => {
  const real = await original<typeof import('./models')>();
  const { Group } = await import('three');
  return {
    ...real,
    loadModel: (key: Parameters<typeof real.loadModel>[0]) => {
      void real.loadModel(key);
      return models.loaded;
    },
    readyModel: (key: Parameters<typeof real.hasGlb>[0]) =>
      models.ready && real.hasGlb(key) ? new Group() : undefined,
  };
});

const W = 300;
const cell = (row: number): MapCompartment => ({
  id: `level-${row}`,
  name: `Level ${row}`,
  shortCode: null,
  labelPrinted: false,
  n: row,
  row,
  col: 1,
  rows: 1,
  cols: 1,
});
const SHELF: Item = {
  id: 'shelf',
  subject: 'place',
  roomId: 'room',
  name: 'Shelf',
  shortCode: null,
  model: 'bookcase_80x30x180_3',
  x: 1.6,
  z: 0.2,
  rot: 0,
  on: null,
  parentId: 'room',
  isContainer: false,
  quantity: 1,
  auto: true,
  grid: { columns: 1, rows: 3, kind: 'levels' },
  compartments: [cell(1), cell(2), cell(3)],
};
const PLAN: Plan = {
  levels: [{ key: '_', id: null, name: 'Home', short: '1' }],
  rooms: [
    {
      id: 'room',
      levelKey: '_',
      name: 'Office',
      shortCode: null,
      kindKey: 'room',
      x: 0,
      z: 0,
      w: 4,
      d: 4,
      kind: 'room',
      surface: 'wood',
    },
  ],
  items: [SHELF],
};

let width = W;
let height = 184;
let hidden = false;
let frames: FrameRequestCallback[] = [];
let resized: () => void = () => {};
/** Runs the frames asked for, and those they ask for, at 100 ms each; how many there were. */
let clock = 0;
function play(most = 50): number {
  let n = 0;
  while (frames.length > 0 && n < most) {
    const due = frames;
    frames = [];
    clock += 100;
    for (const f of due) f(clock);
    n++;
  }
  return n;
}

beforeEach(() => {
  renderers.length = 0;
  frames = [];
  width = W;
  height = 184;
  hidden = false;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => height);
  // A label's.
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(40);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(16);
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, 0, width, height),
  );
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  vi.stubGlobal('devicePixelRatio', 3);
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: false,
    media,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(f: () => void) {
        resized = f;
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function make(compact: boolean, events: Partial<EngineEvents> = {}, plan = PLAN) {
  const stage = document.createElement('div');
  const canvas = document.createElement('canvas');
  const labels = document.createElement('div');
  const tip = document.createElement('div');
  stage.append(canvas, labels, tip);
  document.body.append(stage);
  const engine = new MapEngine({
    stage,
    canvas,
    labels,
    tip,
    plan,
    quality: 'detailed',
    levelKey: '_',
    compact,
    info: {
      countIn: () => 1,
      flags: () => [],
      preview: () => [],
      insideCount: () => 0,
      text: {
        onIt: String,
        more: String,
        inside: String,
        openFloor: '',
        changeFloor: '',
        sep: ', ',
      },
    },
    events: { onState() {}, onChange() {}, onDrawRoom() {}, onHint() {}, ...events },
  });
  const renderer = renderers.at(-1);
  if (!renderer) throw new Error('no renderer');
  return { engine, stage, canvas, labels, renderer };
}
type Made = ReturnType<typeof make>;

/** Where a compartment is on the canvas, from −1 to 1 either way: its front, or its middle. */
function onScreen({ renderer }: Made, id: string, middle = false, x = SHELF.x): THREE.Vector3 {
  const box = compartmentBoxes(SHELF.model, { columns: 1, rows: 3 }, SHELF.compartments ?? []).get(
    id,
  );
  if (!box) throw new Error(`no ${id}`);
  const front = middle ? 0 : box.d / 2;
  const at = new THREE.Vector3(x + box.x, box.y, SHELF.z + box.z + front);
  return at.project(renderer.camera as THREE.Camera);
}
function tap(made: Made, at: THREE.Vector3, pointerType = 'touch') {
  const init = {
    clientX: ((at.x + 1) / 2) * width,
    clientY: ((1 - at.y) / 2) * height,
    pointerId: 1,
    isPrimary: true,
    pointerType,
  };
  made.canvas.dispatchEvent(new PointerEvent('pointerdown', init));
  made.canvas.dispatchEvent(new PointerEvent('pointerup', init));
}

describe('a compact map', () => {
  it('draws at most 1.5 pixels to one, without shadows; the full map 2, with them', () => {
    const small = make(true);
    expect(small.renderer.ratio).toBe(1.5);
    expect(small.renderer.shadowMap.enabled).toBe(false);
    play();
    const lights: boolean[] = [];
    (small.renderer.scene as THREE.Scene).traverse((o) => {
      if (o instanceof THREE.Light) lights.push(o.castShadow);
    });
    expect(lights).toEqual([false, false]);
    const full = make(false);
    expect(full.renderer.ratio).toBe(2);
    expect(full.renderer.shadowMap.enabled).toBe(true);
  });

  it('draws only when something changes', () => {
    const { engine, renderer } = make(true);
    play();
    const before = renderer.draws;
    expect(before).toBeGreaterThan(0);
    expect(play()).toBe(0);
    engine.drill('room');
    // A camera move of 420 ms, and then still.
    expect(play()).toBeLessThan(10);
    expect(renderer.draws).toBeGreaterThan(before + 1);
    expect(play()).toBe(0);
  });

  it('draws nothing in the background, and finishes its move when it is seen again', () => {
    const made = make(true);
    play();
    made.engine.focusItem('shelf');
    play(2);
    hidden = true;
    const before = made.renderer.draws;
    play();
    made.engine.request();
    expect(frames).toHaveLength(0);
    expect(made.renderer.draws).toBe(before);
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(play()).toBeGreaterThan(3);
    expect(Math.abs(onScreen(made, 'level-2').x)).toBeLessThan(0.05);
  });

  it('draws nothing while it is in no page', () => {
    const { engine, stage, renderer } = make(true);
    play();
    stage.remove();
    const before = renderer.draws;
    engine.drill('room');
    expect(play()).toBe(0);
    expect(renderer.draws).toBe(before);
    document.body.append(stage);
    engine.wake();
    play();
    expect(renderer.draws).toBeGreaterThan(before);
  });

  it('draws again in the same frame as it shrinks: a new size clears the canvas', () => {
    const { renderer } = make(true);
    play();
    const before = renderer.draws;
    height = 140;
    resized();
    expect(renderer.sizes.at(-1)).toEqual([W, 140]);
    expect(renderer.draws).toBe(before + 1);
  });

  it('leaves dragging, the wheel and touch to the page', () => {
    const { stage, canvas, renderer } = make(true);
    play();
    const before = renderer.draws;
    const init = { pointerId: 1, isPrimary: true, clientX: 150, cancelable: true };
    for (const [type, clientY] of [
      ['pointerdown', 90],
      ['pointermove', 40],
      ['pointerup', 10],
    ] as const)
      expect(canvas.dispatchEvent(new PointerEvent(type, { ...init, clientY }))).toBe(true);
    expect(canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 90, cancelable: true }))).toBe(
      true,
    );
    expect(play()).toBe(0);
    expect(renderer.draws).toBe(before);
    for (const el of [stage, canvas]) expect(el.style.touchAction).toBe('');
  });

  it('a tap on a floor is on the room, and in the room on the furniture', () => {
    const onTap = vi.fn();
    const made = make(true, { onTap });
    play();
    tap(made, onScreen(made, 'level-2'));
    expect(onTap).toHaveBeenLastCalledWith({ type: 'room', id: 'room' });
    made.engine.drill('room');
    play();
    tap(made, onScreen(made, 'level-2'));
    expect(onTap).toHaveBeenLastCalledWith({ type: 'item', id: 'shelf' });
    expect(onTap).toHaveBeenCalledTimes(2);
  });

  it('a tap on furniture opens it at once, framed or not, and never a compartment', () => {
    const onTap = vi.fn();
    const onPart = vi.fn();
    const made = make(true, { onTap, onPart });
    play();
    for (const part of [null, 'level-2']) {
      made.engine.focusItem('shelf', part);
      play();
      tap(made, onScreen(made, 'level-2'));
      expect(onTap).toHaveBeenLastCalledWith({ type: 'item', id: 'shelf' });
    }
    expect(onTap).toHaveBeenCalledTimes(2);
    expect(onPart).not.toHaveBeenCalled();
  });

  it('names the rooms on a floor, and nothing in a room', () => {
    const { engine, labels } = make(true);
    const shown = () => [...labels.children].filter((l) => !(l as HTMLElement).hidden);
    play();
    expect(shown().map((l) => l.textContent)).toEqual(['Office']);
    engine.drill('room');
    play();
    expect(shown()).toHaveLength(0);
  });

  it('shows a room whole, shrunk too: furniture at its back wall up to the top', () => {
    const made = make(true);
    play();
    made.engine.drill('room');
    play();
    const y = (at: THREE.Vector3) => at.project(made.renderer.camera as THREE.Camera).y;
    for (const h of [184, 100]) {
      height = h;
      resized();
      expect(y(new THREE.Vector3(SHELF.x + 0.4, 1.8, SHELF.z)), `${h} px`).toBeLessThan(1);
      expect(y(new THREE.Vector3(4, 0, 4)), `${h} px`).toBeGreaterThan(-1);
    }
  });

  it('gives its WebGL context back', () => {
    const { engine, renderer } = make(true);
    engine.dispose();
    expect(renderer.lost).toBe(true);
  });
});

describe('a compartment on the map', () => {
  it('is framed with the ones beside it in view', () => {
    const made = make(false);
    play();
    made.engine.focusItem('shelf', 'level-2');
    play();
    expect(onScreen(made, 'level-2', true).y).toBeCloseTo(0);
    for (const id of ['level-1', 'level-3'])
      expect(Math.abs(onScreen(made, id, true).y), id).toBeLessThan(1);
  });

  describe.each(['touch', 'mouse', 'pen'])('by %s', (pointer) => {
    const other: Item = { ...SHELF, id: 'other', name: 'Other', x: 2.6 };
    const box: Item = { ...SHELF, id: 'box', name: 'Box', model: 'box', x: 0.4, z: 2.5 };
    delete box.grid;
    delete box.compartments;
    const plan = { ...PLAN, items: [SHELF, other, box] };

    it('is picked by the second tap: the first selects the furniture', () => {
      const onPart = vi.fn();
      const made = make(false, { onPart });
      play();
      const at = onScreen(made, 'level-2');
      tap(made, at, pointer);
      expect(made.engine.state.selected).toEqual({ type: 'item', id: 'shelf' });
      expect(onPart).not.toHaveBeenCalled();
      tap(made, at, pointer);
      expect(onPart.mock.calls).toEqual([['shelf', 'level-2']]);
    });

    it('is picked at once in furniture the camera is on, from one to the next', () => {
      const onPart = vi.fn();
      const made = make(false, { onPart }, plan);
      play();
      made.engine.select({ type: 'item', id: 'shelf' });
      made.engine.focusItem('shelf', 'level-2');
      play();
      tap(made, onScreen(made, 'level-1'), pointer);
      expect(onPart.mock.calls).toEqual([['shelf', 'level-1']]);
    });

    it('isn’t picked by the first tap on other furniture', () => {
      const onPart = vi.fn();
      const made = make(false, { onPart }, plan);
      play();
      made.engine.select({ type: 'item', id: 'shelf' });
      made.engine.focusItem('shelf');
      play();
      tap(made, onScreen(made, 'level-2', false, other.x), pointer);
      expect(made.engine.state.selected).toEqual({ type: 'item', id: 'other' });
      expect(onPart).not.toHaveBeenCalled();
      made.engine.focusItem('other');
      play();
      tap(made, onScreen(made, 'level-2', false, other.x), pointer);
      expect(onPart.mock.calls).toEqual([['other', 'level-2']]);
    });

    it('isn’t picked from a box opened in the furniture: that goes back to all of it', () => {
      const onPart = vi.fn();
      const made = make(false, { onPart }, plan);
      play();
      made.engine.drill('room');
      play();
      made.engine.select({ type: 'item', id: 'shelf' });
      // The camera is on its way to the box, the shelf still in view.
      made.engine.focusItem('box');
      tap(made, onScreen(made, 'level-2'), pointer);
      expect(onPart.mock.calls).toEqual([['shelf', null]]);
    });
  });
});

describe.each([
  ['a phone', 390, 700],
  ['a desktop', 1200, 800],
])('what the camera frames on %s', (_, w, h) => {
  const plain = (id: string, over: Partial<Item>): Item => {
    const it: Item = { ...SHELF, id, name: id, ...over };
    delete it.grid;
    delete it.compartments;
    return it;
  };
  const desk = plain('desk', { model: 'desk', x: 0.4, z: 2 });
  const plan: Plan = {
    ...PLAN,
    items: [
      SHELF,
      desk,
      plain('box', { model: 'box', x: 2.5, z: 2 }),
      plain('crate', { model: 'box', x: 0.6, z: 2.1, on: 'desk' }),
    ],
  };
  /** The share of the clear part of the map it fills, the way that is fullest. */
  const filled = (id: string, part: string | null = null) => {
    width = w;
    height = h;
    const made = make(false, {}, plan);
    play();
    made.engine.focusItem(id, part);
    play();
    const camera = made.renderer.camera as THREE.OrthographicCamera;
    const it = plan.items.find((i) => i.id === id) as Item;
    const cells = compartmentBoxes(SHELF.model, { columns: 1, rows: 3 }, SHELF.compartments ?? []);
    const c = part ? cells.get(part) : undefined;
    const whole = id === 'shelf' ? { w: 0.8, d: 0.3, h: 1.8 } : { w: 0.6, d: 0.4, h: 0.34 };
    const size = c ?? whole;
    const mid = c
      ? new THREE.Vector3(it.x + c.x, c.y, it.z + c.z)
      : new THREE.Vector3(it.x + size.w / 2, size.h / 2, it.z + size.d / 2);
    const px: THREE.Vector3[] = [];
    for (const x of [-0.5, 0.5])
      for (const y of [-0.5, 0.5])
        for (const z of [-0.5, 0.5])
          px.push(new THREE.Vector3(x * size.w, y * size.h, z * size.d).add(mid).project(camera));
    const run = (v: number[]) => (Math.max(...v) - Math.min(...v)) / 2;
    // 8 px are left clear at the top and at the bottom.
    return Math.max(run(px.map((p) => p.x)), (run(px.map((p) => p.y)) * h) / (h - 16));
  };

  it('is a compartment or a box at 50 to 60%, on the floor or on a desk', () => {
    for (const [id, part] of [
      ['shelf', 'level-2'],
      ['box', null],
      ['crate', null],
    ] as const) {
      expect(filled(id, part), id).toBeGreaterThan(0.5);
      expect(filled(id, part), id).toBeLessThan(0.6);
    }
  });

  it('is whole furniture at 77%, as before', () => {
    expect(filled('shelf')).toBeCloseTo(1 / 1.3, 2);
  });
});

describe('a real model', () => {
  it('is drawn by every map waiting for it, whichever asked first', async () => {
    // As when someone opens the full map while the small one is still loading.
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    const plan = { ...PLAN, items: [{ ...SHELF, model: 'sofa' as const }] };
    const small = make(true, {}, plan);
    const full = make(false, {}, plan);
    play();
    const before = [small.renderer.draws, full.renderer.draws];
    models.arrive();
    await models.loaded;
    play();
    expect(small.renderer.draws).toBeGreaterThan(before[0] ?? 0);
    expect(full.renderer.draws).toBeGreaterThan(before[1] ?? 0);
  });
});
