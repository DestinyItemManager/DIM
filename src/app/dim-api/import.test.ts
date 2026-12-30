import { ExportResponse, Loadout, SearchType } from '@destinyitemmanager/dim-api-types';
import { Notify, notifications$ } from 'app/notifications/notifications';
import type { DimThunkDispatch, RootState } from 'app/store/types';
import { DestinyClass } from 'bungie-api-ts/destiny2';
import { applyMiddleware, legacy_createStore as createStore } from 'redux';
import { thunk } from 'redux-thunk';
import { profileLoadedFromIDB } from './basic-actions';

// The app store module has to load first, or the import cycle through it
// (reducers -> ... -> media-queries -> store) leaves the root reducer
// uninitialized when the store is created.
let allReducers: typeof import('app/store/reducers').default;
let observerMiddleware: typeof import('app/store/observerMiddleware').observerMiddleware;
let importDataBackup: typeof import('./import').importDataBackup;
let dimApiInitialState: typeof import('./reducer').initialState;
beforeAll(async () => {
  await import('app/store/store');
  allReducers = (await import('app/store/reducers')).default;
  ({ initialState: dimApiInitialState } = await import('./reducer'));
  ({ observerMiddleware } = await import('app/store/observerMiddleware'));
  ({ importDataBackup } = await import('./import'));
});

const d2Key = '98765-d2';
const d1Key = '98765-d1';
const otherKey = '11111-d2';

/**
 * A store where the user has DIM Sync turned off, so imports go straight into
 * local data. Importing with DIM Sync on goes through the DIM API.
 */
function makeStore() {
  const store = createStore<RootState, any>(
    allReducers,
    applyMiddleware(observerMiddleware, thunk),
  );
  // Stand in for the data DIM already had saved locally
  store.dispatch(
    profileLoadedFromIDB({
      settings: { ...dimApiInitialState.settings, itemSize: 40 },
      profiles: {
        [d2Key]: {
          profileLastLoaded: 0,
          loadouts: { old: loadout('old') },
          tags: { '1': { id: '1', tag: 'junk' } },
          triumphs: [100],
        },
        [otherKey]: {
          profileLastLoaded: 0,
          loadouts: { other: loadout('other') },
          tags: {},
          triumphs: [],
        },
      },
      itemHashTags: {},
      searches: { 1: [], 2: [] },
      updateQueue: [],
      globalSettings: dimApiInitialState.globalSettings,
    }),
  );
  return { getState: () => store.getState(), dispatch: store.dispatch as DimThunkDispatch };
}

const backup: ExportResponse = {
  settings: { itemSize: 50 },
  loadouts: [
    { platformMembershipId: '98765', destinyVersion: 2, loadout: loadout('a') },
    { platformMembershipId: '98765', destinyVersion: 1, loadout: loadout('d1') },
  ],
  tags: [
    { platformMembershipId: '98765', destinyVersion: 2, annotation: { id: '2', tag: 'favorite' } },
    { platformMembershipId: '98765', destinyVersion: 1, annotation: { id: '3', notes: 'D1 note' } },
  ],
  itemHashTags: [{ hash: 500, tag: 'keep' }],
  triumphs: [{ platformMembershipId: '98765', triumphs: [200, 300] }],
  searches: [
    {
      destinyVersion: 2,
      search: {
        query: 'is:masterwork is:weapon',
        usageCount: 3,
        lastUsage: 1000,
        saved: true,
        type: SearchType.Item,
      },
    },
  ],
};

describe('importDataBackup without DIM Sync', () => {
  let notifications: Notify[];
  let unsubscribe: () => void;
  beforeEach(() => {
    notifications = [];
    unsubscribe = notifications$.subscribe((n) => notifications.push(n));
  });
  afterEach(() => unsubscribe());

  it('replaces local data with the backup', async () => {
    const store = makeStore();
    await store.dispatch(importDataBackup(backup));
    const { dimApi } = store.getState();

    expect(dimApi.settings.itemSize).toBe(50);
    expect(dimApi.profiles[d2Key]).toMatchObject({
      loadouts: { a: loadout('a') },
      tags: { '2': { id: '2', tag: 'favorite' } },
      triumphs: [200, 300],
    });
    expect(dimApi.profiles[d1Key]).toMatchObject({
      loadouts: { d1: loadout('d1') },
      tags: { '3': { id: '3', notes: 'D1 note' } },
    });
    expect(dimApi.itemHashTags).toEqual({ 500: { hash: 500, tag: 'keep' } });
    expect(dimApi.searches[2]).toEqual([backup.searches[0].search]);
    expect(notifications.map((n) => n.type)).toEqual(['success']);
  });

  it('keeps data for profiles that are not in the backup', async () => {
    const store = makeStore();
    await store.dispatch(importDataBackup(backup));

    expect(store.getState().dimApi.profiles[otherKey].loadouts).toEqual({
      other: loadout('other'),
    });
  });

  it('shows an error and changes nothing for a file with no DIM data', async () => {
    const store = makeStore();
    const before = store.getState().dimApi;
    await store.dispatch(importDataBackup({} as ExportResponse));

    expect(store.getState().dimApi).toBe(before);
    expect(notifications.map((n) => n.type)).toEqual(['error']);
  });
});

function loadout(id: string): Loadout {
  return {
    id,
    name: `loadout ${id}`,
    classType: DestinyClass.Warlock,
    equipped: [],
    unequipped: [],
    clearSpace: false,
  };
}
