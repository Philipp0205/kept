/**
 * Which room's amber corner a finger is on. Drawn, the corner is a few pixels wide on a phone
 * showing a whole floor; a finger takes the nearest one within TOUCH_REACH of it, a 44 px target.
 * A mouse still has to be on the corner itself. In canvas pixels, so it needs no scene to test.
 */

/** Half of the 44 px a finger needs. */
export const TOUCH_REACH = 22;

/** A corner on the screen, and how long its room's shorter side is there. */
export type Corner = { id: string; x: number; y: number; side: number; selected: boolean };

/** What the finger is on: the room, or a thing standing in it. */
export type Under = { type: 'room' | 'item'; roomId: string | undefined };

export function cornerNear(
  at: { x: number; y: number },
  corners: readonly Corner[],
  under: Under | null,
): string | null {
  let best: string | null = null;
  let nearest = Number.POSITIVE_INFINITY;
  for (const c of corners) {
    // A thing under the finger is what it means to move, unless the room is the one being edited.
    if (under?.type === 'item' && !c.selected) continue;
    // On the room itself the corner takes at most a third of it, so a small room can still be
    // tapped and moved.
    const reach = under?.roomId === c.id ? Math.min(TOUCH_REACH, c.side / 3) : TOUCH_REACH;
    const d = Math.hypot(at.x - c.x, at.y - c.y);
    if (d > reach || d >= nearest) continue;
    nearest = d;
    best = c.id;
  }
  return best;
}
