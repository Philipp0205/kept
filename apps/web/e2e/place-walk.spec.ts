/**
 * Walking the house on a phone, end to end against the real server (the `homebox` instance,
 * e2e/instances.ts, behind HTTPS): with the box-first layout, on by default, a room's page leads
 * with its shelves and boxes as large cards in the order they stand on the map. Each attempt makes
 * a location of its own through the API and deletes it at the end (#336), then:
 *
 * - the room's cards are in the map's order, two a row and big enough for a thumb, with the loose
 *   things under them;
 * - a tap on the shelf, then on its box, goes in, and the box shows what is inside;
 * - with long German names the path stays on one line, opened at its end, and never widens the page.
 *
 * The room and the box are checked with axe (nothing above "minor"). Phone only: a wide screen has
 * no cards.
 *
 *   KEPT_E2E_INSTANCES=homebox pnpm --filter @kept/web exec playwright test place-walk.spec.ts \
 *     --project phone
 */
import { type Page, test } from '@playwright/test';
import { HOMEBOX_INSTANCE } from './instances';
import { attemptName, axe, expect, IBRAHIM, onlyOn, people } from './tls-people';

const { BASE, person, api, dropLocation } = people(HOMEBOX_INSTANCE);

test.use({ baseURL: BASE, ignoreHTTPSErrors: true });

const ROOM = 'Hauswirtschaftsraum im Untergeschoss';
const SHELF = 'Schwerlastregal an der Fensterseite';
const BOX = 'Weihnachtsdekoration';

/** The room with a cupboard and a shelf, a box on the shelf and one on the floor, and a broom. */
async function furnish(page: Page, loc: string): Promise<string> {
  const call = api(page);
  const { places } = await call.get<{ places: { id: string; name: string }[] }>(
    `/api/v1/locations/${loc}/places`,
  );
  const room = places.find((p) => p.name === ROOM)?.id as string;
  expect(room, JSON.stringify(places)).toBeTruthy();
  const place = async (name: string) =>
    (
      await call.post<{ id: string }>(`/api/v1/locations/${loc}/places`, {
        name,
        kindKey: 'zone',
        parentId: room,
      })
    ).id;
  const thing = async (name: string, at: { placeId: string } | { containerId: string }) =>
    (await call.post<{ id: string }>('/api/v1/things', { locationId: loc, name, ...at })).id;
  // Whatever holds something is a box.
  const box = async (name: string, placeId: string, inside: string) => {
    const id = await thing(name, { placeId });
    await thing(inside, { containerId: id });
    return id;
  };
  const cupboard = await place('Besenschrank');
  const shelf = await place(SHELF);
  await box(BOX, shelf, 'Lichterkette');
  const crate = await box('Kiste 2', room, 'Schrauben');
  await thing('Besen', { placeId: room });
  // The shelf at the back, the crate in front of it, the cupboard by the door.
  const node = (id: string, z: number) => ({
    id,
    x: 20,
    z,
    rot: 0,
    model: 'box',
    hostId: null,
    height: null,
  });
  await call.put(`/api/v1/locations/${loc}/layout`, {
    version: null,
    rooms: [{ id: room, x: 0, z: 0, w: 500, d: 500, kind: 'room', surface: 'wood' }],
    nodes: [node(shelf, 20), node(crate, 200), node(cupboard, 400)],
  });
  return room;
}

/** The path is one line, shown at its end, and the page is no wider than the screen. */
async function expectOneLine(page: Page, name: string) {
  const steps = page.getByRole('navigation', { name }).getByRole('list');
  await expect(steps).toBeVisible();
  const at = await steps.evaluate((el) => ({
    tops: new Set(
      [...el.querySelectorAll('a')].map((a) => Math.round(a.getBoundingClientRect().top)),
    ).size,
    left: Math.round(el.scrollWidth - el.clientWidth - el.scrollLeft),
    scrolls: el.scrollWidth > el.clientWidth,
    wider: document.documentElement.scrollWidth - window.innerWidth,
  }));
  expect(at.tops).toBe(1);
  expect(at.scrolls).toBe(true);
  expect(Math.abs(at.left)).toBeLessThanOrEqual(1);
  expect(at.wider).toBeLessThanOrEqual(0);
}

test('room, shelf, box: large cards in the map’s order, and one line of path', async ({
  browser,
}) => {
  onlyOn('phone');
  test.setTimeout(180_000);
  const name = attemptName('Lindenweg');
  const { context, page } = await person(browser, IBRAHIM);
  let loc: string | undefined;
  try {
    loc = (
      await api(page).post<{ id: string }>('/api/v1/locations', {
        name,
        kind: 'home',
        preset: 'essentials',
        timezone: 'Africa/Cairo',
        currency: 'EGP',
        rooms: [ROOM],
      })
    ).id;
    const room = await furnish(page, loc);

    await page.goto(`/p/${room}`);
    await expect(page.getByRole('heading', { name: ROOM, level: 1 })).toBeVisible();
    const cards = page.locator('[data-walk-card]');
    await expect(cards).toHaveText([
      /^Schwerlastregal.*1 box$/,
      /^Kiste 2.*1 thing$/,
      /^Besenschrank/,
    ]);
    const width = page.viewportSize()?.width ?? 0;
    for (const card of await cards.all()) {
      const size = await card.boundingBox();
      expect(size?.width).toBeGreaterThan(width / 3);
      expect(size?.height).toBeGreaterThan(88);
    }
    const contents = page.getByRole('list', { name: `Contents of ${ROOM}` });
    await expect(contents.getByRole('link', { name: 'Besen', exact: true })).toBeVisible();
    await expectOneLine(page, 'Path');
    await axe(page, 'a room as cards');

    await cards.first().click();
    await expect(page.getByRole('heading', { name: SHELF, level: 1 })).toBeVisible();
    await expectOneLine(page, 'Path');
    await expect(cards).toHaveText([/^Weihnachtsdekoration.*1 thing$/]);

    await cards.first().click();
    await expect(page.getByRole('heading', { name: BOX, level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Lichterkette/ })).toBeVisible();
    await expectOneLine(page, 'Where it is');
    await axe(page, 'a box with its path on one line');

    // And back up by the path.
    await page
      .getByRole('navigation', { name: 'Where it is' })
      .getByRole('link', { name: ROOM })
      .click();
    await expect(page.getByRole('heading', { name: ROOM, level: 1 })).toBeVisible();
  } finally {
    await dropLocation(page, { id: loc, name });
    await context.close();
  }
});
