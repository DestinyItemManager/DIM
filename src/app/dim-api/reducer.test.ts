import md5 from '@beyond-js/md5';
import {
  ItemAnnotation,
  Loadout,
  ProfileResponse,
  ProfileUpdateResult,
  Search,
  SearchType,
} from '@destinyitemmanager/dim-api-types';
import { DestinyAccount } from 'app/accounts/destiny-account';
import {
  setItemHashNote,
  setItemHashTag,
  setItemNote,
  setItemTag,
  setItemTagsBulk,
  tagCleanup,
} from 'app/inventory/actions';
import { deleteLoadout, updateLoadout } from 'app/loadout/actions';
import { notifications$, Notify } from 'app/notifications/notifications';
import { CUSTOM_TOTAL_STAT_HASH } from 'app/search/d2-known-values';
import { setSettingAction } from 'app/settings/actions';
import { Settings } from 'app/settings/initial-settings';
import { identity } from 'app/utils/functions';
import { BungieMembershipType, DestinyClass } from 'bungie-api-ts/destiny2';
import { produce, WritableDraft } from 'immer';
import { ProfileUpdateWithRollback } from './api-types';
import {
  allDataDeleted,
  finishedUpdates,
  flushUpdatesFailed,
  prepareToFlushUpdates,
  profileLoaded,
  profileLoadedFromIDB,
  saveSearch,
  searchDeleted,
  searchUsed,
  setApiPermissionGranted,
  trackTriumph,
} from './basic-actions';
import {
  initialState as apiInitialState,
  dimApi,
  DimApiAction,
  DimApiState,
  ensureProfile,
} from './reducer';
import { makeProfileKeyFromAccount } from './selectors';

const currentAccount: DestinyAccount = {
  membershipId: '98765',
  destinyVersion: 2,
  displayName: 'Foobar',
  originalPlatformType: BungieMembershipType.TigerPsn,
  platformLabel: 'PlayStation',
  platforms: [BungieMembershipType.TigerPsn],
  lastPlayed: new Date(),
};
const currentAccountKey = '98765-d2';

const initialState: DimApiState = {
  ...apiInitialState,
  apiPermissionGranted: true,
};

describe('dim api reducer', () => {
  const cases: {
    name: string;
    /**
     * Actions to run to set the initial state before our test actions. These
     * will be "flushed" already.
     */
    setup?: (state: WritableDraft<DimApiState>) => void;
    /**
     * A list of actions to run, followed by prepareToFlushUpdates. The tuple
     * option allows specifying a different account than `currentAccount`.
     */
    actions: (DimApiAction | [DimApiAction, DestinyAccount])[];
    /**
     * A function for checking expectations on the state after the action.
     */
    checkState: (state: DimApiState) => void;
    /**
     * The expected queue after prepareToFlushUpdates. Only the action and
     * payload need to be included.
     */
    expectedQueue: Pick<ProfileUpdateWithRollback, 'action' | 'payload'>[];
    /**
     * Set this to skip the reverse-update check.
     */
    noReverse?: boolean;
  }[] = [
    {
      name: 'setSetting: changes settings',
      actions: [setSettingAction('autoLockTagged', true)],
      checkState: (state) => {
        expect(state.settings.autoLockTagged).toBe(true);
      },
      expectedQueue: [
        {
          action: 'setting',
          payload: {
            autoLockTagged: true,
          },
        },
      ],
    },
    {
      name: 'setItemTag: sets tags if there were none before',
      actions: [setItemTag({ itemId: '1234', tag: 'favorite' })],
      checkState: (state) => {
        expect(state.profiles[currentAccountKey].tags['1234'].tag).toBe('favorite');
      },
      expectedQueue: [
        {
          action: 'tag',
          payload: {
            id: '1234',
            tag: 'favorite',
          },
        },
      ],
    },
    {
      name: 'setItemTag: clears set tags',
      actions: [
        setItemTag({ itemId: '1234', tag: 'favorite' }),
        setItemTag({ itemId: '1234', tag: undefined }),
      ],
      checkState: (state) => {
        expect(state.profiles[currentAccountKey].tags['1234']).toBeUndefined();
      },
      expectedQueue: [
        {
          action: 'tag',
          payload: {
            id: '1234',
            tag: null,
          },
        },
      ],
    },
    {
      name: 'setItemHashTag: sets tags if there were none before',
      actions: [setItemHashTag({ itemHash: 1234, tag: 'favorite' })],
      checkState: (state) => {
        expect(state.itemHashTags[1234].tag).toBe('favorite');
      },
      expectedQueue: [
        {
          action: 'item_hash_tag',
          payload: {
            hash: 1234,
            tag: 'favorite',
          },
        },
      ],
    },
    {
      name: 'setItemHashTag: clears set tags',
      actions: [
        setItemHashTag({ itemHash: 1234, tag: 'favorite' }),
        setItemHashTag({ itemHash: 1234, tag: undefined }),
      ],
      checkState: (state) => {
        expect(state.itemHashTags[1234]?.tag).toBeUndefined();
      },
      expectedQueue: [
        {
          action: 'item_hash_tag',
          payload: {
            hash: 1234,
            tag: null,
          },
        },
      ],
    },
    {
      name: 'setItemTag/setNote: can set both tag and note',
      actions: [
        setItemTag({ itemId: '1234', tag: 'favorite' }),
        setItemNote({ itemId: '1234', note: 'foo' }),
      ],
      checkState: (state) => {
        expect(state.profiles[currentAccountKey].tags['1234'].tag).toBe('favorite');
        expect(state.profiles[currentAccountKey].tags['1234'].notes).toBe('foo');
      },
      expectedQueue: [
        {
          action: 'tag',
          payload: {
            id: '1234',
            tag: 'favorite',
            notes: 'foo',
          },
        },
      ],
    },
    {
      name: 'setItemTag/setNote: can set both tag and note',
      actions: [
        setItemHashTag({ itemHash: 1234, tag: 'favorite' }),
        setItemHashNote({ itemHash: 1234, note: 'foo' }),
      ],
      checkState: (state) => {
        expect(state.itemHashTags[1234].tag).toBe('favorite');
        expect(state.itemHashTags[1234].notes).toBe('foo');
      },
      expectedQueue: [
        {
          action: 'item_hash_tag',
          payload: {
            hash: 1234,
            tag: 'favorite',
            notes: 'foo',
          },
        },
      ],
    },
    {
      name: 'searchUsed: can track valid queries',
      actions: [searchUsed({ query: '(is:masterwork) (is:weapon)', type: SearchType.Item })],
      checkState: (state) => {
        const search = state.searches[2][0];
        expect(search.query).toBe('is:masterwork is:weapon');
        expect(search.usageCount).toBe(1);
        expect(search.saved).toBe(false);
      },
      expectedQueue: [
        {
          action: 'search',
          payload: {
            query: 'is:masterwork is:weapon',
            type: SearchType.Item,
          },
        },
      ],
      noReverse: true,
    },
    {
      name: 'saveSearch: can save valid queries',
      setup: (state) => {
        state.searches[2] = [
          {
            usageCount: 1,
            lastUsage: 919191,
            saved: false,
            query: 'is:masterwork is:weapon',
            type: SearchType.Item,
          },
        ];
      },
      actions: [
        saveSearch({ query: '(is:masterwork) (is:weapon)', saved: true, type: SearchType.Item }),
      ],
      checkState: (state) => {
        const search = state.searches[2][0];
        expect(search.query).toBe('is:masterwork is:weapon');
        expect(search.saved).toBe(true);
      },
      expectedQueue: [
        {
          action: 'save_search',
          payload: {
            query: 'is:masterwork is:weapon',
            saved: true,
            type: SearchType.Item,
          },
        },
      ],
    },
    {
      name: 'saveSearch: can unsave valid queries',
      setup: (state) => {
        state.searches[2] = [
          {
            usageCount: 1,
            lastUsage: 919191,
            saved: true,
            query: 'is:masterwork is:weapon',
            type: SearchType.Item,
          },
        ];
      },
      actions: [
        saveSearch({ query: '(is:masterwork) (is:weapon)', saved: false, type: SearchType.Item }),
      ],
      checkState: (state) => {
        const search = state.searches[2][0];
        expect(search.query).toBe('is:masterwork is:weapon');
        expect(search.saved).toBe(false);
      },
      expectedQueue: [
        {
          action: 'save_search',
          payload: {
            query: 'is:masterwork is:weapon',
            saved: false,
            type: SearchType.Item,
          },
        },
      ],
    },
    {
      name: 'saveSearch: does not save invalid queries',
      actions: [saveSearch({ query: 'deepsight:incomplete', saved: true, type: SearchType.Item })],
      checkState: (state) => {
        expect(state.searches).toMatchObject({
          [1]: [],
          [2]: [],
        });
      },
      expectedQueue: [],
    },
    {
      name: 'saveSearch: can unsave previously saved invalid queries',
      setup: (state) => {
        state.searches[2] = [
          {
            usageCount: 1,
            lastUsage: 919191,
            saved: true,
            // This is invalid, but it might have been saved before we changed the rules
            query: 'deepsight:incomplete',
            type: SearchType.Item,
          },
        ];
      },
      actions: [saveSearch({ query: 'deepsight:incomplete', saved: false, type: SearchType.Item })],
      checkState: (state) => {
        // FIXME maybe delete this outright? It'll be cleaned up the next time DIM loads the remote profile anyway...
        const search = state.searches[2][0];
        expect(search.query).toBe('deepsight:incomplete');
        expect(search.saved).toBe(false);
      },
      expectedQueue: [
        {
          action: 'save_search',
          payload: {
            query: 'deepsight:incomplete',
            saved: false,
            type: SearchType.Item,
          },
        },
      ],
    },
    {
      name: 'deleteSearch: can delete previously saved invalid queries',
      setup: (state) => {
        state.searches[2] = [
          {
            usageCount: 1,
            lastUsage: 1000,
            saved: true,
            // This is invalid, but it might have been saved before we changed the rules
            query: 'deepsight:incomplete',
            type: SearchType.Item,
          },
        ];
      },
      actions: [searchDeleted({ query: 'deepsight:incomplete', type: SearchType.Item })],
      checkState: (state) => {
        // FIXME maybe delete this outright? It'll be cleaned up the next time DIM loads the remote profile anyway...
        expect(state.searches[2].length).toBe(0);
      },
      expectedQueue: [
        {
          action: 'delete_search',
          payload: {
            query: 'deepsight:incomplete',
            type: SearchType.Item,
          },
        },
      ],
    },
    {
      name: 'updateLoadout: can save a loadout',
      actions: [
        updateLoadout({
          id: '1234',
          name: 'before foo',
          classType: DestinyClass.Warlock,
          items: [],
          clearSpace: false,
        }),
      ],
      checkState: (state) => {
        expect(state.profiles[currentAccountKey].loadouts['1234'].name).toBe('before foo');
      },
      expectedQueue: [
        {
          action: 'loadout',
          payload: {
            id: '1234',
            name: 'before foo',
            classType: DestinyClass.Warlock,
            equipped: [],
            unequipped: [],
            clearSpace: false,
          },
        },
      ],
    },
    {
      name: 'updateLoadout: can update a loadout',
      setup: (state) => {
        state.profiles[currentAccountKey].loadouts['1234'] = {
          id: '1234',
          name: 'before foo',
          classType: DestinyClass.Warlock,
          equipped: [],
          unequipped: [],
          clearSpace: false,
        };
        return state;
      },
      actions: [
        updateLoadout({
          id: '1234',
          name: 'foo', // changed name
          classType: DestinyClass.Warlock,
          items: [],
          clearSpace: false,
        }),
      ],
      checkState: (state) => {
        expect(state.profiles[currentAccountKey].loadouts['1234'].name).toBe('foo');
      },
      expectedQueue: [
        {
          action: 'loadout',
          payload: {
            id: '1234',
            name: 'foo',
            classType: DestinyClass.Warlock,
            equipped: [],
            unequipped: [],
            clearSpace: false,
          },
        },
      ],
    },
    {
      name: 'updateLoadout: can delete a loadout',
      setup: (state) => {
        state.profiles[currentAccountKey].loadouts['1234'] = {
          id: '1234',
          name: 'before foo',
          classType: DestinyClass.Warlock,
          equipped: [],
          unequipped: [],
          clearSpace: false,
        };
        return state;
      },
      actions: [deleteLoadout('1234')],
      checkState: (state) => {
        expect(state.profiles[currentAccountKey].loadouts['1234']).toBeUndefined();
      },
      expectedQueue: [
        {
          action: 'delete_loadout',
          payload: '1234',
        },
      ],
    },
    {
      name: 'setItemTagsBulk: tags several items at once',
      setup: (state) => {
        state.profiles[currentAccountKey].tags['1'] = { id: '1', tag: 'keep' };
      },
      actions: [
        setItemTagsBulk([
          { itemId: '1', tag: 'junk' },
          { itemId: '2', tag: 'junk' },
        ]),
      ],
      checkState: (state) => {
        expect(state.profiles[currentAccountKey].tags['1'].tag).toBe('junk');
        expect(state.profiles[currentAccountKey].tags['2'].tag).toBe('junk');
      },
      expectedQueue: [
        { action: 'tag', payload: { id: '1', tag: 'junk' } },
        { action: 'tag', payload: { id: '2', tag: 'junk' } },
      ],
    },
    {
      name: 'trackTriumph: tracks a triumph',
      actions: [trackTriumph({ recordHash: 100, tracked: true })],
      checkState: (state) => {
        expect(state.profiles[currentAccountKey].triumphs).toEqual([100]);
      },
      expectedQueue: [{ action: 'track_triumph', payload: { recordHash: 100, tracked: true } }],
    },
    {
      name: 'trackTriumph: untracks a triumph',
      setup: (state) => {
        // Untracking and then rolling back re-adds the triumph at the end
        state.profiles[currentAccountKey].triumphs = [200, 100];
      },
      actions: [trackTriumph({ recordHash: 100, tracked: false })],
      checkState: (state) => {
        expect(state.profiles[currentAccountKey].triumphs).toEqual([200]);
      },
      expectedQueue: [{ action: 'track_triumph', payload: { recordHash: 100, tracked: false } }],
    },
    {
      name: 'tagCleanup: removes tags for items that no longer exist',
      setup: (state) => {
        state.profileLoaded = true;
        state.profiles[currentAccountKey].tags = {
          '1': { id: '1', tag: 'keep' },
          '2': { id: '2', notes: 'gone' },
          '3': { id: '3', tag: 'junk' },
        };
      },
      actions: [tagCleanup(['1', '2'])],
      checkState: (state) => {
        expect(state.profiles[currentAccountKey].tags).toEqual({ '3': { id: '3', tag: 'junk' } });
      },
      expectedQueue: [{ action: 'tag_cleanup', payload: ['1', '2'] }],
      // A rejected cleanup can't be undone, but the next profile load restores the tags
      noReverse: true,
    },
  ];

  for (const {
    name,
    actions,
    checkState,
    expectedQueue = [],
    setup = identity,
    noReverse = false,
  } of cases) {
    it(name, () => {
      // Set up the state
      const setupState = produce(initialState, (draft) => {
        const profileKey = makeProfileKeyFromAccount(currentAccount);
        ensureProfile(draft, profileKey);
        setup(draft);
        draft.updateQueue = [];
        draft.updateInProgressWatermark = 0;
        return draft;
      });

      // Apply all the input actions and call prepareToFlushUpdates
      const updatedState = [...actions, prepareToFlushUpdates()].reduce((s, action) => {
        if (Array.isArray(action)) {
          return dimApi(s, action[0], action[1]);
        }
        return dimApi(s, action, currentAccount);
      }, setupState);

      // Run test-specific checks
      checkState(updatedState);

      expect(updatedState.updateQueue.length).toEqual(expectedQueue.length);
      let i = 0;
      for (const entry of updatedState.updateQueue) {
        const { action, payload } = entry;
        const { action: expectedAction, payload: expectedPayload } = expectedQueue[i];
        expect(action).toBe(expectedAction);
        if (typeof payload === 'string') {
          expect(payload).toBe(expectedPayload);
        } else {
          expect(payload).toMatchObject(expectedPayload);
        }
        i++;
      }

      // Fail all the updates in the queue and make sure they reverse back to the initial state
      const reversed = dimApi(
        updatedState,
        finishedUpdates(
          new Array<ProfileUpdateResult>(updatedState.updateInProgressWatermark).fill({
            status: 'Failed',
          }),
        ),
      );
      if (!noReverse) {
        expect(reversed).toEqual(setupState);
      }
    });
  }
});

describe('loadout searches', () => {
  it('keeps loadout filters in history and allows saving and deleting them', () => {
    const search = { query: 'is:fashiononly', type: SearchType.Loadout };
    const recent = { ...search, usageCount: 1, lastUsage: 1000, saved: false };
    const loaded = dimApi(
      initialState,
      profileLoaded({ account: currentAccount, profileResponse: { searches: [recent] } }),
    );
    expect(loaded.searches[2]).toEqual([recent]);
    expect(loaded.updateQueue).toHaveLength(0);

    const saved = dimApi(loaded, saveSearch({ ...search, saved: true }), currentAccount);
    expect(saved.searches[2]).toEqual([{ ...recent, saved: true }]);
    expect(saved.updateQueue).toMatchObject([
      { action: 'save_search', payload: { ...search, saved: true } },
    ]);
    const deleted = dimApi(saved, searchDeleted(search), currentAccount);
    expect(deleted.searches[2]).toHaveLength(0);
  });

  it('keeps the same query in item and loadout searches separate', () => {
    const item = { query: 'name:arc', type: SearchType.Item };
    const loadout = { ...item, type: SearchType.Loadout };
    const used = dimApi(initialState, searchUsed(item), currentAccount);
    const saved = dimApi(used, saveSearch({ ...loadout, saved: true }), currentAccount);
    expect(saved.searches[2]).toMatchObject([
      { ...item, saved: false },
      { ...loadout, saved: true },
    ]);
    const both = dimApi(saved, saveSearch({ ...item, saved: true }), currentAccount);
    const queued = dimApi(both, prepareToFlushUpdates(), currentAccount).updateQueue;
    expect(queued.filter((update) => update.action === 'save_search')).toMatchObject([
      { payload: { ...loadout, saved: true } },
      { payload: { ...item, saved: true } },
    ]);
    const deleted = dimApi(both, searchDeleted(loadout), currentAccount);
    expect(deleted.searches[2]).toMatchObject([{ ...item, saved: true }]);
  });
});

describe('prepareToFlushUpdates', () => {
  const cases: {
    name: string;
    /**
     * Actions to run to set the initial state before our test actions. These
     * will be "flushed" already.
     */
    setupActions?: DimApiAction[];
    /**
     * A list of actions to run, followed by prepareToFlushUpdates. The tuple
     * option allows specifying a different account than `currentAccount`.
     */
    actions: (DimApiAction | [DimApiAction, DestinyAccount])[];
    /**
     * After prepareToFlushUpdates, the queue should look as if these actions
     * had been run (e.g. reordered, or with multiple updates consolidated).
     */
    expectedActions?: (DimApiAction | [DimApiAction, DestinyAccount])[];
    /**
     * The expected queue after prepareToFlushUpdates. Use this if you can't
     * express the queue state with expectedActions.
     */
    expectedQueue?: ProfileUpdateWithRollback[];
    /**
     * The expected inProgressWatermark value. If not set it defaults to
     * expectedQueue.length.
     */
    expectedInProgressWatermark?: number;
  }[] = [
    {
      name: 'can coalesce settings',
      actions: [
        // Turn autolock items on
        setSettingAction('autoLockTagged', true),
        // Modify another setting
        setSettingAction('itemSize', 35),
        // Turn autolock items back off
        setSettingAction('autoLockTagged', false),
      ],
      expectedActions: [
        // The autoLockTagged setting should cancel out
        setSettingAction('itemSize', 35),
      ],
    },
    {
      name: 'can handle multiple profile updates',
      actions: [
        // Turn autolock items on
        setSettingAction('autoLockTagged', true),
        // Save a tag for D2
        setItemTag({ itemId: '1234', tag: 'favorite' }),
        // Save a tag for D1, same profile
        [setItemTag({ itemId: '1231903', tag: 'keep' }), { ...currentAccount, destinyVersion: 1 }],
        // Save a tag for D2, same profile
        setItemTag({ itemId: '76543', tag: 'junk' }),
      ],
      expectedInProgressWatermark: 3, // Because the D1 tag is outside the queue
      expectedActions: [
        // Turn autolock items on
        setSettingAction('autoLockTagged', true),
        // Save a tag for D2
        setItemTag({ itemId: '1234', tag: 'favorite' }),
        // Save a tag for D2, same profile
        setItemTag({ itemId: '76543', tag: 'junk' }),
        // The D1 tag should be moved to the end
        [setItemTag({ itemId: '1231903', tag: 'keep' }), { ...currentAccount, destinyVersion: 1 }],
      ],
    },
    {
      name: 'can handle multiple profile updates with settings last',
      actions: [
        // Save a tag for D2
        setItemTag({ itemId: '1234', tag: 'favorite' }),
        // Save a tag for D2, same profile
        setItemTag({ itemId: '76543', tag: 'junk' }),
        // Turn autolock items on
        setSettingAction('autoLockTagged', true),
      ],
      // Exactly the same
      expectedActions: [
        setItemTag({ itemId: '1234', tag: 'favorite' }),
        setItemTag({ itemId: '76543', tag: 'junk' }),
        setSettingAction('autoLockTagged', true),
      ],
    },
    {
      name: 'can handle loadouts',
      setupActions: [
        updateLoadout({
          id: '1234',
          name: 'before foo',
          classType: DestinyClass.Warlock,
          items: [],
          clearSpace: false,
        }),
      ],
      actions: [
        updateLoadout({
          id: '1234',
          name: 'foo',
          classType: DestinyClass.Warlock,
          items: [],
          clearSpace: false,
        }),
        // Update the name
        updateLoadout({
          id: '1234',
          name: 'foobar',
          classType: DestinyClass.Warlock,
          items: [],
          clearSpace: false,
        }),
        deleteLoadout('1234'),
      ],
      expectedActions: [deleteLoadout('1234')],
    },
    {
      name: 'can handle setting both tags and notes',
      actions: [
        setItemTag({ itemId: '1234', tag: 'favorite' }),
        setItemNote({ itemId: '1234', note: 'woohoo' }),
        setItemTag({ itemId: '1234', tag: undefined }),
      ],
      expectedQueue: [
        // Tag and notes are coalesced into a single update
        {
          action: 'tag',
          payload: {
            id: '1234',
            tag: null,
            notes: 'woohoo',
            craftedDate: undefined,
          },
          before: {
            id: '1234',
            tag: null,
            notes: null,
          },
          platformMembershipId: currentAccount.membershipId,
          destinyVersion: 2,
        },
      ],
    },
  ];

  for (const {
    name,
    actions,
    expectedQueue = [],
    expectedActions = [],
    setupActions = [],
    expectedInProgressWatermark = expectedQueue.length + expectedActions.length,
  } of cases) {
    it(name, () => {
      // Apply the setup actions
      const setupState = [
        ...setupActions,
        prepareToFlushUpdates(),
        finishedUpdates(
          new Array<ProfileUpdateResult>(setupActions.length).fill({ status: 'Success' }),
        ),
      ].reduce((s, action) => dimApi(s, action, currentAccount), initialState);
      setupState.updateQueue = [];
      setupState.updateInProgressWatermark = 0;

      // Apply all the input actions, then prepareToFlushUpdates
      const updatedState = [...actions, prepareToFlushUpdates()].reduce((s, action) => {
        if (Array.isArray(action)) {
          return dimApi(s, action[0], action[1]);
        }
        return dimApi(s, action, currentAccount);
      }, setupState);
      expect(updatedState.updateInProgressWatermark).toBe(expectedInProgressWatermark);

      // Generate the expected queue
      const resolvedExpectedQueue = expectedQueue.length
        ? expectedQueue
        : expectedActions.reduce((s, action) => {
            if (Array.isArray(action)) {
              return dimApi(s, action[0], action[1]);
            }
            return dimApi(s, action, currentAccount);
          }, setupState).updateQueue;

      expect(updatedState.updateQueue).toEqual(resolvedExpectedQueue);
    });
  }
});

describe('finishedUpdates', () => {
  it('can mark success', () => {
    let state = dimApi(initialState, setSettingAction('autoLockTagged', true));
    state = dimApi(state, setItemTag({ itemId: '1234', tag: 'favorite' }), currentAccount);
    state = dimApi(state, prepareToFlushUpdates());

    const updatedState = dimApi(
      state,
      finishedUpdates([{ status: 'Success' }, { status: 'Success' }]),
    );

    expect(updatedState.updateInProgressWatermark).toBe(0);
    expect(updatedState.updateQueue).toEqual([]);
  });

  it('only rolls back the updates the server rejected', () => {
    const notifications: Notify[] = [];
    const unsubscribe = notifications$.subscribe((n) => notifications.push(n));
    const state = reduce(
      initialState,
      setItemTag({ itemId: '1', tag: 'favorite' }),
      setItemTag({ itemId: '2', tag: 'junk' }),
      updateLoadout(dimLoadout('a')),
      prepareToFlushUpdates(),
      // NotFound counts as success - e.g. deleting something that's already gone
      finishedUpdates([
        { status: 'Success' },
        { status: 'InvalidArgument' },
        { status: 'NotFound' },
      ]),
    );
    unsubscribe();

    expect(state.profiles[currentAccountKey].tags).toEqual({ '1': { id: '1', tag: 'favorite' } });
    expect(Object.keys(state.profiles[currentAccountKey].loadouts)).toEqual(['a']);
    expect(state.updateQueue).toEqual([]);
    expect(notifications.map((n) => n.type)).toEqual(['error']);
  });

  it('keeps changes made while a flush was in flight', () => {
    const state = reduce(
      initialState,
      setItemTag({ itemId: '1', tag: 'favorite' }),
      prepareToFlushUpdates(),
      setItemTag({ itemId: '2', tag: 'junk' }),
      finishedUpdates([{ status: 'Success' }]),
    );

    expect(state.profiles[currentAccountKey].tags).toEqual({
      '1': { id: '1', tag: 'favorite' },
      '2': { id: '2', tag: 'junk' },
    });
    expect(state.updateInProgressWatermark).toBe(0);
    expect(state.updateQueue).toMatchObject([{ action: 'tag', payload: { id: '2', tag: 'junk' } }]);
  });

  it('does not undo a newer change to the same item when an older one is rejected', () => {
    const state = reduce(
      initialState,
      setItemTag({ itemId: '1', tag: 'favorite' }),
      prepareToFlushUpdates(),
      setItemTag({ itemId: '1', tag: 'junk' }),
      finishedUpdates([{ status: 'InvalidArgument' }]),
    );

    // The junk tag is still queued to be sent, so it should still show
    expect(state.profiles[currentAccountKey].tags['1']?.tag).toBe('junk');
    expect(state.updateQueue).toMatchObject([{ action: 'tag', payload: { id: '1', tag: 'junk' } }]);
  });
});

describe('flushUpdatesFailed', () => {
  it('keeps the queue so it can be retried, combined with later changes', () => {
    const failed = reduce(
      initialState,
      setItemTag({ itemId: '1', tag: 'favorite' }),
      prepareToFlushUpdates(),
      setItemTag({ itemId: '1', tag: 'junk' }),
      flushUpdatesFailed(),
    );
    expect(failed.updateInProgressWatermark).toBe(0);
    expect(failed.profiles[currentAccountKey].tags['1'].tag).toBe('junk');

    const retry = reduce(failed, prepareToFlushUpdates());
    expect(retry.updateInProgressWatermark).toBe(1);
    expect(retry.updateQueue).toMatchObject([
      { action: 'tag', payload: { id: '1', tag: 'junk' }, before: { id: '1', tag: null } },
    ]);
  });
});

describe('turning off DIM Sync', () => {
  it('drops queued updates but keeps the data locally', () => {
    const disabled = reduce(
      { ...initialState, profileLoaded: true },
      setItemTag({ itemId: '1', tag: 'favorite' }),
      setApiPermissionGranted(false),
    );
    expect(disabled.updateQueue).toEqual([]);
    expect(disabled.profileLoaded).toBe(false);
    expect(disabled.profiles[currentAccountKey].tags['1'].tag).toBe('favorite');

    // Later changes are only saved locally
    const later = reduce(
      disabled,
      setItemTag({ itemId: '2', tag: 'junk' }),
      prepareToFlushUpdates(),
    );
    expect(later.profiles[currentAccountKey].tags['2'].tag).toBe('junk');
    expect(later.updateQueue).toEqual([]);
    expect(later.updateInProgressWatermark).toBe(0);
  });
});

describe('allDataDeleted', () => {
  it('clears profiles, settings and pending updates', () => {
    const state = reduce(
      initialState,
      setSettingAction('itemSize', 50),
      setItemTag({ itemId: '1', tag: 'favorite' }),
      allDataDeleted(),
    );
    expect(state.profiles).toEqual({});
    expect(state.settings).toEqual(apiInitialState.settings);
    expect(state.updateQueue).toEqual([]);
  });
});

describe('profileLoaded', () => {
  const otherAccount: DestinyAccount = { ...currentAccount, membershipId: '11111' };
  const otherAccountKey = makeProfileKeyFromAccount(otherAccount);

  /** Data already stored locally before each load. */
  const existing = {
    loadouts: { a: apiLoadout('a'), b: apiLoadout('b') },
    tags: { '1': { id: '1', tag: 'favorite' }, '2': { id: '2', tag: 'junk' } } as Record<
      string,
      ItemAnnotation
    >,
    triumphs: [100, 200],
    itemHashTags: { '500': { hash: 500, tag: 'favorite' as const } },
    searches: [search('is:masterwork is:weapon'), search('is:armor is:exotic')],
  };

  const existingState = produce(initialState, (draft) => {
    draft.profiles[currentAccountKey] = {
      profileLastLoaded: 0,
      loadouts: existing.loadouts,
      tags: existing.tags,
      triumphs: existing.triumphs,
      sync: 'old-token',
    };
    draft.profiles[otherAccountKey] = {
      profileLastLoaded: 0,
      loadouts: { other: apiLoadout('other') },
      tags: { '9': { id: '9', tag: 'keep' } },
      triumphs: [900],
    };
    draft.itemHashTags = existing.itemHashTags;
    draft.searches[2] = existing.searches;
  });

  const cases: {
    name: string;
    response: ProfileResponse;
    expected: {
      loadouts: string[];
      tags: Record<string, ItemAnnotation>;
      triumphs: number[];
      itemHashTags: number[];
      searches: Pick<Search, 'query' | 'saved'>[];
    };
  }[] = [
    {
      name: 'a full load replaces the stored data for this profile',
      response: {
        loadouts: [apiLoadout('c')],
        tags: [{ id: '3', tag: 'keep' }],
        triumphs: [300],
        itemHashTags: [{ hash: 600, tag: 'junk' }],
        searches: [search('is:crafted is:weapon')],
      },
      expected: {
        loadouts: ['c'],
        tags: { '3': { id: '3', tag: 'keep' } },
        triumphs: [300],
        itemHashTags: [600],
        searches: [{ query: 'is:crafted is:weapon', saved: false }],
      },
    },
    {
      name: 'a sync adds and updates changed data',
      response: {
        sync: true,
        loadouts: [apiLoadout('a', 'renamed'), apiLoadout('c')],
        tags: [
          { id: '2', tag: 'keep' },
          { id: '3', tag: 'infuse' },
        ],
        triumphs: [300],
        itemHashTags: [{ hash: 600, tag: 'junk' }],
        searches: [search('is:masterwork is:weapon', { saved: true }), search('is:crafted')],
      },
      expected: {
        loadouts: ['a', 'b', 'c'],
        tags: {
          '1': { id: '1', tag: 'favorite' },
          '2': { id: '2', tag: 'keep' },
          '3': { id: '3', tag: 'infuse' },
        },
        triumphs: [100, 200, 300],
        itemHashTags: [500, 600],
        searches: [
          { query: 'is:masterwork is:weapon', saved: true },
          { query: 'is:armor is:exotic', saved: false },
          { query: 'is:crafted', saved: false },
        ],
      },
    },
    {
      name: 'a sync removes deleted data',
      response: {
        sync: true,
        deletedLoadoutIds: ['a'],
        deletedTagsIds: ['1'],
        deletedTriumphs: [100],
        deletedItemHashTagHashes: [500],
        deletedSearchHashes: [md5('is:armor is:exotic')],
      },
      expected: {
        loadouts: ['b'],
        tags: { '2': { id: '2', tag: 'junk' } },
        triumphs: [200],
        itemHashTags: [],
        searches: [{ query: 'is:masterwork is:weapon', saved: false }],
      },
    },
    {
      name: 'a sync with no changes keeps everything',
      response: { sync: true },
      expected: {
        loadouts: ['a', 'b'],
        tags: existing.tags,
        triumphs: [100, 200],
        itemHashTags: [500],
        searches: existing.searches,
      },
    },
  ];

  for (const { name, response, expected } of cases) {
    it(name, () => {
      const state = dimApi(
        existingState,
        profileLoaded({
          account: currentAccount,
          profileResponse: { ...response, syncToken: 'new-token' },
        }),
      );

      const profile = state.profiles[currentAccountKey];
      expect(profile.sync).toBe('new-token');
      expect(Object.keys(profile.loadouts).sort()).toEqual(expected.loadouts);
      expect(profile.tags).toEqual(expected.tags);
      expect(profile.triumphs.toSorted()).toEqual(expected.triumphs);
      expect(Object.keys(state.itemHashTags).map(Number)).toEqual(expected.itemHashTags);
      expect(state.searches[2].map(({ query, saved }) => ({ query, saved }))).toEqual(
        expected.searches.map(({ query, saved }) => ({ query, saved })),
      );
      // Loading one profile never touches another
      expect(state.profiles[otherAccountKey]).toEqual(existingState.profiles[otherAccountKey]);
      // Loading from the server doesn't need to send anything back
      expect(state.updateQueue).toEqual([]);
    });
  }

  it('updates a changed loadout during a sync', () => {
    const state = dimApi(
      existingState,
      profileLoaded({
        account: currentAccount,
        profileResponse: { sync: true, loadouts: [apiLoadout('a', 'renamed')] },
      }),
    );
    expect(state.profiles[currentAccountKey].loadouts.a.name).toBe('renamed');
  });

  it('keeps the same searches when a sync has no search changes', () => {
    const state = dimApi(
      existingState,
      profileLoaded({
        account: currentAccount,
        profileResponse: { sync: true, searches: [], deletedSearchHashes: [] },
      }),
    );
    expect(state.searches).toBe(existingState.searches);
  });

  it('drops searches that are no longer valid from history on the first load', () => {
    const state = dimApi(
      initialState,
      profileLoaded({
        account: currentAccount,
        profileResponse: {
          searches: [
            search('is:masterwork is:weapon'),
            search('deepsight:incomplete'),
            search('deepsight:incomplete is:weapon', { saved: true }),
          ],
        },
      }),
    );

    expect(state.searches[2].map((s) => s.query)).toEqual([
      'is:masterwork is:weapon',
      'deepsight:incomplete is:weapon',
    ]);
    // The server is told to delete it too
    expect(state.updateQueue).toMatchObject([
      { action: 'delete_search', payload: { query: 'deepsight:incomplete' } },
    ]);
  });

  it('keeps changes that have not been sent yet when the full profile loads', () => {
    // e.g. the flush failed and DIM fell back to loading the profile anyway
    const state = reduce(
      existingState,
      setItemTag({ itemId: '1', tag: 'infuse' }),
      profileLoaded({
        account: currentAccount,
        profileResponse: { tags: [{ id: '1', tag: 'favorite' }] },
      }),
    );

    expect(state.profiles[currentAccountKey].tags['1'].tag).toBe('infuse');
    expect(state.updateQueue).toMatchObject([
      { action: 'tag', payload: { id: '1', tag: 'infuse' } },
    ]);
  });

  it('keeps searches used since the last flush in history without counting them twice', () => {
    const state = reduce(
      existingState,
      searchUsed({ query: 'is:masterwork is:weapon', type: SearchType.Item }),
      searchUsed({ query: 'is:crafted is:weapon', type: SearchType.Item }),
      profileLoaded({
        account: currentAccount,
        profileResponse: { searches: [search('is:masterwork is:weapon', { usageCount: 5 })] },
      }),
    );

    expect(state.searches[2].map(({ query, usageCount }) => ({ query, usageCount }))).toEqual([
      { query: 'is:masterwork is:weapon', usageCount: 5 },
      { query: 'is:crafted is:weapon', usageCount: 1 },
    ]);
  });
});

describe('settings migration', () => {
  const cases: {
    name: string;
    settings: Partial<Settings> | Record<string, unknown>;
    expected: Partial<Settings>;
  }[] = [
    {
      name: 'converts numbers stored as strings',
      settings: { charCol: '4', charColMobile: '2', inventoryClearSpaces: '3', itemSize: '50' },
      expected: { charCol: 4, charColMobile: 2, inventoryClearSpaces: 3, itemSize: 50 },
    },
    {
      name: 'splits the old element sort into weapon and armor element sorts',
      settings: { itemSortOrderCustom: ['element', 'name'], itemSortReversals: ['element'] },
      expected: {
        itemSortOrderCustom: ['elementWeapon', 'elementArmor', 'name'],
        itemSortReversals: ['elementWeapon', 'elementArmor'],
      },
    },
    {
      name: 'converts old custom total stats into custom stats',
      settings: { customTotalStatsByClass: { [DestinyClass.Hunter]: [1000, 2000] } },
      expected: {
        customTotalStatsByClass: {},
        customStats: [
          {
            // Translated, and i18n isn't set up here
            label: expect.any(String) as string,
            shortLabel: 'custom',
            class: DestinyClass.Hunter,
            weights: { 1000: 1, 2000: 1 },
            statHash: CUSTOM_TOTAL_STAT_HASH + 1 + DestinyClass.Hunter,
          },
        ],
      },
    },
    {
      name: 'removes duplicated custom stats',
      settings: {
        customStats: [
          customStat(CUSTOM_TOTAL_STAT_HASH - 1, 'first'),
          customStat(CUSTOM_TOTAL_STAT_HASH - 1, 'duplicate'),
          customStat(CUSTOM_TOTAL_STAT_HASH - 2, 'second'),
        ],
      },
      expected: {
        customStats: [
          customStat(CUSTOM_TOTAL_STAT_HASH - 1, 'first'),
          customStat(CUSTOM_TOTAL_STAT_HASH - 2, 'second'),
        ],
      },
    },
  ];

  for (const { name, settings, expected } of cases) {
    it(`${name} when loading from DIM Sync`, () => {
      const state = dimApi(
        initialState,
        profileLoaded({
          account: currentAccount,
          profileResponse: { settings: settings as Settings },
        }),
      );
      expect(state.settings).toMatchObject(expected);
      // The fixed settings are saved back to the server
      const sentSettings = Object.assign(
        {},
        ...state.updateQueue.map((update) => update.action === 'setting' && update.payload),
      ) as Partial<Settings>;
      expect(sentSettings).toMatchObject(expected);
    });

    it(`${name} when loading from local storage`, () => {
      const state = dimApi(
        initialState,
        profileLoadedFromIDB({
          ...savedState(),
          settings: { ...apiInitialState.settings, ...settings },
        }),
      );
      expect(state.settings).toMatchObject(expected);
    });
  }
});

describe('profileLoadedFromIDB', () => {
  it('restores the saved data and pending updates', () => {
    const pending = reduce(initialState, setItemTag({ itemId: '1', tag: 'favorite' })).updateQueue;
    const saved = savedState({
      settings: { ...apiInitialState.settings, itemSize: 50 },
      profiles: {
        [currentAccountKey]: {
          profileLastLoaded: 0,
          loadouts: { a: apiLoadout('a') },
          tags: { '1': { id: '1', tag: 'favorite' } },
          triumphs: [100],
        },
      },
      itemHashTags: { '500': { hash: 500, tag: 'junk' } },
      searches: { 1: [], 2: [search('is:masterwork is:weapon', { saved: true })] },
      updateQueue: pending,
    });

    const state = dimApi(initialState, profileLoadedFromIDB(saved));

    expect(state.profileLoadedFromIndexedDb).toBe(true);
    expect(state.settings.itemSize).toBe(50);
    expect(state.profiles).toEqual(saved.profiles);
    expect(state.itemHashTags).toEqual(saved.itemHashTags);
    expect(state.searches).toEqual(saved.searches);
    expect(state.updateQueue).toEqual(pending);
  });

  it('just marks loading done when nothing was saved', () => {
    const before = reduce(initialState, setItemTag({ itemId: '1', tag: 'favorite' }));
    const state = dimApi(before, profileLoadedFromIDB(undefined));
    expect(state).toEqual({ ...before, profileLoadedFromIndexedDb: true });
  });

  it('keeps changes made before the saved data finished loading', () => {
    const state = reduce(
      initialState,
      setItemTag({ itemId: '1', tag: 'favorite' }),
      profileLoadedFromIDB(
        savedState({
          profiles: {
            [currentAccountKey]: {
              profileLastLoaded: 0,
              loadouts: {},
              tags: { '2': { id: '2', tag: 'junk' } },
              triumphs: [],
            },
          },
        }),
      ),
    );

    expect(state.profiles[currentAccountKey].tags).toEqual({
      '1': { id: '1', tag: 'favorite' },
      '2': { id: '2', tag: 'junk' },
    });
    expect(state.updateQueue).toMatchObject([
      { action: 'tag', payload: { id: '1', tag: 'favorite' } },
    ]);
  });
});

/** Run a sequence of actions through the reducer as the current account. */
function reduce(state: DimApiState, ...actions: DimApiAction[]) {
  return actions.reduce((s, action) => dimApi(s, action, currentAccount), state);
}

function dimLoadout(id: string) {
  return {
    id,
    name: `loadout ${id}`,
    classType: DestinyClass.Warlock,
    items: [],
    clearSpace: false,
  };
}

function apiLoadout(id: string, name = `loadout ${id}`): Loadout {
  return {
    id,
    name,
    classType: DestinyClass.Warlock,
    equipped: [],
    unequipped: [],
    clearSpace: false,
  };
}

function search(query: string, overrides: Partial<Search> = {}): Search {
  return {
    query,
    usageCount: 1,
    lastUsage: 1000,
    saved: false,
    type: SearchType.Item,
    ...overrides,
  };
}

function customStat(statHash: number, label: string): Settings['customStats'][number] {
  return { statHash, label, shortLabel: label, class: DestinyClass.Unknown, weights: {} };
}

function savedState(
  overrides: Partial<Parameters<typeof profileLoadedFromIDB>[0]> = {},
): NonNullable<Parameters<typeof profileLoadedFromIDB>[0]> {
  return {
    settings: apiInitialState.settings,
    profiles: {},
    itemHashTags: {},
    searches: { 1: [], 2: [] },
    updateQueue: [],
    globalSettings: apiInitialState.globalSettings,
    ...overrides,
  };
}
