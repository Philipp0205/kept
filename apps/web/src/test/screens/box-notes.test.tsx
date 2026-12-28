/**
 * A box tracked only as a box: nothing in it is a thing of its own, and its notes say what is
 * inside. Its page shows them under Contents as "What's inside", and lists show a line of them
 * where "0 things" would be. A box with tracked things, or with no notes, reads as it always did.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths } from '@/api/inventory/paths';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import { setBoxFirst } from '@/lib/prefs';
import { findHeading, renderApp } from '@/test/app';
import { expectLogicalOnly } from '@/test/render';

// Whole-app renders under a parallel run can pass the 5 s default.
vi.setConfig({ testTimeout: 15_000 });

const P = INV_IDS.place;
const T = INV_IDS.thing;
const NOTES = 'Scart leads and **old chargers**';
const WORDS = 'Scart leads and old chargers';

/** From `md` up; jsdom has no matchMedia, so a test opts in (test/app.tsx unstubs after each). */
function desktop() {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('min-width: 768px'),
    media: q,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }));
}

/** Box 3 (in the Hallway closet) with these notes; emptied unless `tracked`. */
function box3(notes: string | null, { tracked = false } = {}): MockState {
  const state = ownerScenario();
  const box = state.inventory.things.find((x) => x.id === T.box3);
  if (!box) throw new Error('fixture');
  box.notes = notes;
  if (!tracked)
    state.inventory.things = state.inventory.things.filter((x) => x.containerId !== T.box3);
  return state;
}

/** The section under the "Contents" heading; from `md` the tab's own h2 has the name too. */
async function contents() {
  const headings = await screen.findAllByRole('heading', { name: 'Contents', level: 2 });
  const section = headings.map((h) => h.closest('section')).find((s) => s !== null);
  if (!section) throw new Error('no Contents section');
  return section;
}

const isEmpty = (root: HTMLElement) => within(root).queryByText(/is empty$/);

describe("a box's page", () => {
  afterEach(() => setBoxFirst(true));

  it("shows an empty box's notes as What's inside, once, and not as empty", async () => {
    await renderApp(`/t/${T.box3}`, { state: box3(NOTES) });
    await findHeading('Box 3');
    const section = await contents();
    expect(within(section).getByRole('heading', { name: "What's inside" })).toBeInTheDocument();
    // In Markdown, as notes are everywhere else.
    expect(within(section).getByText('old chargers').tagName).toBe('STRONG');
    expect(isEmpty(section)).toBeNull();
    // The phone page is one scroll: Details doesn't repeat them.
    expect(screen.getAllByText('old chargers')).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: 'Notes' })).toBeNull();
    expectLogicalOnly(section);
  });

  it('still takes a thing from the phone’s quick actions, then lists it and moves the notes', async () => {
    const { user, mock } = await renderApp(`/t/${T.box3}`, { state: box3(NOTES) });
    await findHeading('Box 3');
    await user.click(screen.getByRole('button', { name: 'Add a thing' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a thing' });
    await user.type(within(dialog).getByLabelText('Name'), 'Scart lead');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.things)?.body).toMatchObject({
        containerId: T.box3,
        name: 'Scart lead',
      }),
    );
    const list = await screen.findByRole('list', { name: 'Contents of Box 3' });
    expect(within(list).getByRole('link', { name: /Scart lead/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: "What's inside" })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Notes' })).toBeInTheDocument();
  });

  it('keeps Add a thing in the section where the phone has no quick actions', async () => {
    setBoxFirst(false);
    const { user } = await renderApp(`/t/${T.box3}`, { state: box3(NOTES) });
    await findHeading('Box 3');
    const section = await contents();
    expect(within(section).getByRole('heading', { name: "What's inside" })).toBeInTheDocument();
    await user.click(within(section).getByRole('button', { name: 'Add a thing' }));
    expect(await screen.findByRole('dialog', { name: 'Add a thing' })).toBeInTheDocument();
  });

  it('on a computer has Add a thing beside them, and the notes stay in Details', async () => {
    desktop();
    const { user } = await renderApp(`/t/${T.box3}`, { state: box3(NOTES) });
    await findHeading('Box 3');
    const section = await contents();
    expect(within(section).getByText('old chargers')).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'Add a thing' })).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Details' }));
    const details = await screen.findByRole('tabpanel', { name: 'Details' });
    expect(within(details).getByRole('heading', { name: 'Notes' })).toBeInTheDocument();
    expect(within(details).getByText('old chargers')).toBeInTheDocument();
  });

  it('Edit there opens the form that holds the notes, and goes to it on a phone', async () => {
    // jsdom has no scrollIntoView.
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id);
    };
    try {
      const { user } = await renderApp(`/t/${T.box3}`, { state: box3(NOTES) });
      await findHeading('Box 3');
      await user.click(within(await contents()).getByRole('button', { name: 'Edit' }));
      const form = await screen.findByRole('form', { name: 'Edit Box 3' });
      expect(within(form).getByRole('textbox', { name: 'Notes' })).toHaveValue(NOTES);
      expect(scrolled).toContain('thing-overview');
      expect(within(await contents()).queryByRole('button', { name: 'Edit' })).toBeNull();
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
  });

  it('a viewer reads them, with no Edit and no Add a thing', async () => {
    const state = box3(NOTES);
    const home = state.locations.find((l) => l.id === IDS.home);
    if (!home) throw new Error('fixture');
    home.role = 'viewer';
    await renderApp(`/t/${T.box3}`, { state });
    await findHeading('Box 3');
    const section = await contents();
    expect(within(section).getByText('old chargers')).toBeInTheDocument();
    expect(within(section).queryByRole('button')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add a thing' })).toBeNull();
  });

  it.each([
    ['no notes', null],
    ['blank notes', '  \n '],
  ])('with %s an empty box still says it is empty', async (_, notes) => {
    await renderApp(`/t/${T.box3}`, { state: box3(notes) });
    await findHeading('Box 3');
    const section = await contents();
    expect(await within(section).findByText('Box 3 is empty')).toBeInTheDocument();
    expect(
      within(section).getByText(
        "Add what's inside, or write it in the notes if you don't track each thing.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: "What's inside" })).toBeNull();
  });

  it('a box with tracked things lists them, its notes under Notes', async () => {
    await renderApp(`/t/${T.box3}`, { state: box3(NOTES, { tracked: true }) });
    await findHeading('Box 3');
    const list = await screen.findByRole('list', { name: 'Contents of Box 3' });
    expect(within(list).getByRole('link', { name: /Winter scarves/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: "What's inside" })).toBeNull();
    const notes = screen.getByRole('heading', { name: 'Notes' }).closest('section');
    expect(within(notes as HTMLElement).getByText('old chargers')).toBeInTheDocument();
    expect(screen.getAllByText('old chargers')).toHaveLength(1);
  });
});

describe('a box in a list', () => {
  afterEach(() => setBoxFirst(true));

  /** Box 3's row on its place's page, once the tree's counts are in. */
  async function row(state: MockState, shows: string) {
    // The plain list; the phone's cards are in place-walk.test.tsx.
    setBoxFirst(false);
    await renderApp(`/p/${P.hallwayCloset}`, { state });
    await findHeading('Hallway closet');
    const list = await screen.findByRole('list', { name: 'Contents of Hallway closet' });
    await within(list).findByText(shows);
    return within(list).getByRole('link', { name: /^Box 3/ });
  }

  it('shows a line of its notes, without the Markdown, instead of "0 things"', async () => {
    const link = await row(box3(`# In here\n\n- ${NOTES}`), `In here ${WORDS}`);
    expect(link).not.toHaveTextContent('0 things');
  });

  it('with no notes still says "0 things"', async () => {
    expect(await row(box3(null), '0 things')).toBeInTheDocument();
  });

  it('with tracked things says how many, not its notes', async () => {
    const link = await row(box3(NOTES, { tracked: true }), '2 things');
    expect(link).not.toHaveTextContent(WORDS);
  });
});
