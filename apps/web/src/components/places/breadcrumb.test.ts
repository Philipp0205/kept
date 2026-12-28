/** Where a one-line path's view starts, so it never opens with a step cut through a letter. */
import { describe, expect, it } from 'vitest';
import { wholeStepEdge } from './breadcrumb';

/** Home › Hallway closet, 6 px apart. */
const STEPS = [
  { start: 4, end: 44 },
  { start: 50, end: 58, separator: true },
  { start: 64, end: 164 },
];

describe('wholeStepEdge', () => {
  it('goes on past a step the edge cuts and its separator, to the step after them', () => {
    expect(wholeStepEdge(18, 150, STEPS)).toBe(64);
    // A cut separator goes too.
    expect(wholeStepEdge(54, 114, STEPS)).toBe(64);
  });

  it('goes on past a separator the view would open with, uncut', () => {
    for (const edge of [43.5, 44, 47, 50, 50.5]) expect(wholeStepEdge(edge, 168, STEPS)).toBe(64);
  });

  it('opens at the separator when the step after it is wider than the view', () => {
    expect(wholeStepEdge(18, 100, STEPS)).toBe(64);
    expect(wholeStepEdge(18, 99, STEPS)).toBe(50);
  });

  it('opens at the next step when no separator is between', () => {
    const steps = STEPS.map(({ start, end }) => ({ start, end }));
    expect(wholeStepEdge(18, 150, steps)).toBe(50);
  });

  it('works on an axis that runs below zero, as in Arabic', () => {
    const steps = STEPS.map((s) => ({ ...s, start: s.start - 300, end: s.end - 300 }));
    expect(wholeStepEdge(-282, 150, steps)).toBe(-236);
  });

  it('stays at a boundary before a step', () => {
    for (const edge of [0, 4, 4.5, 58, 61, 64]) expect(wholeStepEdge(edge, 168, STEPS)).toBe(edge);
    expect(wholeStepEdge(0, 168, [])).toBe(0);
  });

  it('leaves a last step wider than the view at its end', () => {
    expect(wholeStepEdge(88, 80, STEPS)).toBe(88);
  });

  it('goes back to the start of a last step that fits', () => {
    // The crumb's own padding after it pushed its start out.
    expect(wholeStepEdge(66, 102, STEPS)).toBe(64);
  });
});
