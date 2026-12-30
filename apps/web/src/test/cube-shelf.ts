/** A piece of furniture with compartments for the screen tests. */
import { cellsOf } from '@kept/shared';
import type { StoredPlace } from '@/api/inventory/mock/db';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { ownerScenario } from '@/api/mock/fixtures';

/** A 2 × 4 cube shelf in the office, upright, coded KX01-F{col}{row}. */
export function withShelf() {
  const state = ownerScenario();
  const office = state.inventory.places.find((x) => x.id === INV_IDS.place.office) as StoredPlace;
  const blank = (over: Partial<StoredPlace>): StoredPlace => ({
    id: '',
    locationId: office.locationId,
    parentId: office.id,
    name: '',
    kindKey: 'cube',
    icon: null,
    isUnplaced: false,
    shortCode: null,
    fields: [],
    custom: {},
    secrets: [],
    rowVersion: 1,
    sort: 0,
    deletedAt: null,
    trashBatchId: null,
    deletedBy: null,
    ...over,
  });
  const id = '01970000-0000-7000-8000-00000000f001';
  state.inventory.places.push(
    blank({
      id,
      name: 'Cube shelf 01',
      kindKey: 'furniture',
      childOrder: 'custom',
      layout: {
        kind: 'grid',
        across: 2,
        up: 4,
        orientation: 'upright',
        compartmentName: 'Cube {n}',
        codePattern: '{parent}-F{col:02}{row:02}',
      },
      ownCodes: ['KX01'],
    }),
    ...cellsOf({ kind: 'grid', across: 2, up: 4 }).map((c) =>
      blank({
        id: `01970000-0000-7000-8000-00000000f1${String(c.n).padStart(2, '0')}`,
        parentId: id,
        name: `Cube ${c.n}`,
        sort: c.n - 1,
        cell: { row: c.row, col: c.col, n: c.n },
        ownCodes: [`KX01-F0${c.col}0${c.row}`],
      }),
    ),
  );
  return { state, id };
}
