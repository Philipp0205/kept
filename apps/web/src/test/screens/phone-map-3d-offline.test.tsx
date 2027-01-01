/**
 * The small map on top of a phone's pages while its 3D picture's chunk loads, and when it can't be
 * fetched (offline before its first use): the 2D plan, never an empty panel.
 */
import { act, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { mapPaths } from '@/api/map/paths';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { createMockApi } from '@/api/mock/server';
import { findHeading, renderApp } from '@/test/app';

const chunk = vi.hoisted(() => {
  let fail = () => {};
  const waiting = new Promise<never>((_, reject) => {
    fail = () => reject(new TypeError('Failed to fetch dynamically imported module'));
  });
  waiting.catch(() => {});
  return { asked: false, waiting, fail: () => fail() };
});
vi.mock('@/map/excerpt-3d', () => {
  chunk.asked = true;
  return chunk.waiting;
});

const P = INV_IDS.place;

it('the plan is there while the chunk loads, and stays when it can’t', async () => {
  vi.stubGlobal('WebGL2RenderingContext', class {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    getExtension: () => null,
  } as never);
  const state = ownerScenario();
  await createMockApi(state).fetch(mapPaths.layout(IDS.home), {
    method: 'PUT',
    body: JSON.stringify({
      version: null,
      rooms: [{ id: P.office, x: 0, z: 0, w: 400, d: 400, kind: 'room', surface: 'wood' }],
      nodes: [],
    }),
  });
  await renderApp(`/p/${P.office}`, { state });
  await findHeading('Office');
  await waitFor(() => expect(chunk.asked).toBe(true));
  const plan = () => {
    const el = document.querySelector<HTMLElement>('[data-map-excerpt]');
    expect(el).toHaveAttribute('data-picture', '2d');
    expect(el?.querySelector('[data-plan] svg')).toBeInTheDocument();
    expect(within(el as HTMLElement).getByRole('link', { name: /^Office/ })).toBeInTheDocument();
    return el?.querySelector<HTMLElement>('[data-plan]')?.parentElement?.style.height;
  };
  // As tall as the 3D picture will be, so its arrival moves nothing.
  expect(plan()).toBe('184px');
  await act(async () => chunk.fail());
  await waitFor(() => expect(plan()).not.toBe('184px'));
});
