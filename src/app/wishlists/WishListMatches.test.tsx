import { act, fireEvent, render } from '@testing-library/react';
import RatingIcon from 'app/inventory/RatingIcon';
import { setD2Manifest } from 'app/manifest/actions';
import { manifest } from 'app/manifest/reducer';
import { weaponComponentPCHs } from 'app/search/d2-known-values';
import { faCheck, starOutlineIcon, thumbsDownIcon, thumbsUpIcon } from 'app/shell/icons';
import { normalizeToUnenhanced } from 'app/utils/perk-utils';
import { PlugCategoryHashes, StatHashes } from 'data/d2/generated-enums';
import { Provider } from 'react-redux';
import { combineReducers, legacy_createStore as createStore } from 'redux';
// eslint-disable-next-line no-restricted-imports -- The test override only matches .test.ts files.
import { getTestDefinitions, getTestStores, setupi18n } from 'testing/test-utils';
import WishListMatches from './WishListMatches';
import { loadWishLists, setLocalWishList, showWishListGrades } from './actions';
import { getWishListRating } from './rating';
import { wishLists } from './reducer';
import { compareWishListRolls, masterworkFromNotes } from './roll-comparison';
import { previewMatch } from './selection';
import { builtInWishlists } from './utils';
import { toWishList } from './wishlist-file';
import { combineWishLists, sourceName } from './wishlist-labels';
import { getInventoryWishListRoll } from './wishlists';

beforeAll(setupi18n);

it('distinguishes each grade and keeps trash and ungraded icons', () => {
  expect(getWishListRating({ grade: 'good' }, true).icon).toBe(faCheck);
  expect(getWishListRating({ grade: 'excellent' }, true).icon).toBe(starOutlineIcon);
  expect(getWishListRating({ grade: 'godroll', isUndesirable: true }, true).icon).toBe(
    thumbsDownIcon,
  );
  expect(getWishListRating({}, true).icon).toBe(thumbsUpIcon);
  expect(getWishListRating({ grade: 'godroll', tags: ['Godroll', 'PvP'] }, true).label).toBe(
    'God roll (curator pick) / PvP',
  );
  expect(getWishListRating({ grade: 'good', tags: ['Godroll', 'PvE'] }, true).label).toBe(
    'Good roll (curator rated God roll) / PvE',
  );
});

async function testWeapon() {
  const stores = await getTestStores();
  const example = stores
    .flatMap((s) => s.items)
    .map((item) => {
      const plugs =
        item.sockets?.allSockets.flatMap((s) => (s.plugged ? [s.plugged.plugDef] : [])) ?? [];
      return {
        item,
        traits: plugs.filter((p) => p.plug.plugCategoryHash === PlugCategoryHashes.Frames),
        components: plugs.filter((p) => weaponComponentPCHs.has(p.plug.plugCategoryHash)),
        stat: item.masterworkInfo?.stats?.find((s) => s.isPrimary),
      };
    })
    .find(
      ({ item, traits, components, stat }) =>
        item.bucket.inWeapons && traits.length === 2 && components.length === 2 && stat,
    );
  return example!;
}

it('shows the matched perks and masterwork, and keeps a separate opinion in the popup', async () => {
  const { item, traits, components, stat } = await testWeapon();
  const pair = traits.map((p) => [p.hash]);
  const four = [...components.map((p) => [p.hash]), ...pair];
  const json = JSON.stringify({
    format: 'wishlist.v1',
    itemRolls: [
      { hash: item.hash, plugs: pair, tags: ['pvp'], description: 'Trials' },
      {
        hash: item.hash,
        plugs: four,
        masterworkStats: [stat!.hash],
        tags: ['pve'],
        description: 'Raids',
      },
    ],
  });
  const { wishListRolls } = toWishList([[undefined, json]]);
  const roll = getInventoryWishListRoll(item, new Map([[item.hash, wishListRolls]]))!;
  const store = createStore(combineReducers({ wishLists, manifest }));
  const view = render(
    <Provider store={store}>
      <RatingIcon roll={roll} />
      <WishListMatches item={item} matches={roll.matches} />
    </Provider>,
  );
  expect(view.getByRole('img', { name: 'Thumbs Up' })).toBeDefined();
  act(() => {
    store.dispatch(showWishListGrades(true));
  });
  expect(view.getByRole('img', { name: 'God roll / PvE' })).toBeDefined();
  expect(view.getByText('Raids')).toBeDefined();
  const summary = view.getByText('1 more match');
  expect(view.container.textContent).toContain(stat!.name);
  expect(view.container.textContent).toContain(traits[0].displayProperties.name);
  fireEvent.click(summary);
  expect(summary.closest('details')?.open).toBe(true);
  expect(view.getByText('Good roll / PvP')).toBeDefined();
  expect(view.getByText('Trials')).toBeDefined();
});

it('compares with a complete roll from the same source and activity without changing the grade', async () => {
  const defs = await getTestDefinitions();
  const { item, traits, components, stat } = await testWeapon();
  const other = stat!.hash === StatHashes.Range ? StatHashes.Handling : StatHashes.Range;
  const full = {
    hash: item.hash,
    plugs: [...components, ...traits].map((p) => [p.hash]),
    tags: ['PvP'],
  };
  const { wishListRolls } = toWishList([
    [
      undefined,
      JSON.stringify({
        format: 'wishlist.v1',
        itemRolls: [full, { ...full, masterworkStats: [other], tags: ['PvP', 'Godroll'] }],
      }),
    ],
  ]);
  const byHash = new Map([[item.hash, wishListRolls]]);
  const match = getInventoryWishListRoll(item, byHash)!;
  expect(match.grade).toBe('excellent');
  const comparison = compareWishListRolls(item, wishListRolls, defs, match)!;
  expect(comparison).toMatchObject({ matched: 4, total: 5 });
  expect(comparison.rows.at(-1)).toMatchObject({
    recommended: defs.Stat.get(other).displayProperties.name,
    current: stat!.name,
    state: 'missing',
  });
  const store = createStore(combineReducers({ wishLists, manifest }));
  store.dispatch(showWishListGrades(true));
  const view = render(
    <Provider store={store}>
      <WishListMatches item={item} matches={match.matches} comparison={comparison} />
    </Provider>,
  );
  expect(view.getByText('4/5')).toBeDefined();
  expect(view.getByText('Recommended')).toBeDefined();
  expect(view.getByText('Masterwork')).toBeDefined();
  expect(view.getByText(stat!.name)).toBeDefined();
  expect(view.getByText(defs.Stat.get(other).displayProperties.name)).toBeDefined();
  expect(getInventoryWishListRoll(item, byHash)?.grade).toBe('excellent');

  for (const difference of [
    { tags: ['PvE'] },
    { sourceWishListIndex: 1 },
    { isUndesirable: true },
    { notes: 'Another build' },
  ]) {
    const rules = [wishListRolls[0], { ...wishListRolls[1], ...difference }];
    expect(compareWishListRolls(item, rules, defs, match)?.total).toBe(4);
  }
  const shared = { ...match, tags: ['PvE', 'PvP'], roll: { ...match.roll, tags: ['PvE', 'PvP'] } };
  const pve = { ...wishListRolls[1], tags: ['PvE'], masterworkStats: [stat!.hash] };
  const split = compareWishListRolls(item, [shared.roll, wishListRolls[1], pve], defs, shared);
  expect(split).toMatchObject({
    activity: 'PvE',
    matched: 5,
    total: 5,
    otherActivity: { activity: 'PvP', matched: 4, total: 5 },
  });
  const note = { ...wishListRolls[0], notes: '[MW: Range]' };
  const suggested = compareWishListRolls(item, [note], defs);
  expect(suggested).toMatchObject({ matched: 4, total: 4 });
  expect(suggested?.rows.at(-1)).toMatchObject({ suggested: true, socketIndex: 'masterwork' });
  const exact = { ...wishListRolls[1], masterworkStats: [other, stat!.hash] };
  expect(compareWishListRolls(item, [exact], defs)).toMatchObject({ matched: 5, total: 5 });
});

it('shows the matching primary stat even when it comes second on a crafted weapon', async () => {
  const defs = await getTestDefinitions();
  const { item, traits, components, stat } = await testWeapon();
  const hash = stat!.hash === StatHashes.Range ? StatHashes.Handling : StatHashes.Range;
  const second = { ...stat!, hash, name: defs.Stat.get(hash).displayProperties.name };
  const crafted = { ...item, masterworkInfo: { stats: [stat!, second] } };
  const rule = {
    hash: item.hash,
    plugs: [...components, ...traits].map((perk) => [perk.hash]),
    masterworkStats: [hash],
  };
  const { wishListRolls } = toWishList([
    [undefined, JSON.stringify({ format: 'wishlist.v1', itemRolls: [rule] })],
  ]);
  const hit = getInventoryWishListRoll(crafted, new Map([[item.hash, wishListRolls]]));
  expect(hit?.grade).toBe('godroll');
  const comparison = compareWishListRolls(crafted, wishListRolls, defs, hit);
  expect(comparison?.matched).toBe(5);
  expect(comparison?.rows.at(-1)).toMatchObject({ current: second.name, state: 'equipped' });
});

it('shows a missing perk and owned alternatives without making a near miss a wishlist match', async () => {
  const defs = await getTestDefinitions();
  const items = (await getTestStores()).flatMap((s) => s.items).filter((i) => i.bucket.inWeapons);
  const examples = items.flatMap((item) => {
    const sockets = item.sockets?.allSockets.filter((s) => s.isPerk && s.plugged) ?? [];
    const available = sockets.find(
      (s) =>
        s.plugOptions.length > 1 &&
        weaponComponentPCHs.has(s.plugged?.plugDef.plug.plugCategoryHash),
    );
    const owned = new Set(
      sockets.flatMap((s) => s.plugOptions.map((p) => normalizeToUnenhanced(p.plugDef.hash))),
    );
    const absent = sockets
      .flatMap((s) => s.plugSet?.plugs ?? [])
      .find(
        (p) =>
          p.plugDef.plug.plugCategoryHash === PlugCategoryHashes.Frames &&
          !p.cannotCurrentlyRoll &&
          !owned.has(normalizeToUnenhanced(p.plugDef.hash)),
      );
    return available && absent ? [{ item, available, absent }] : [];
  });
  const { item, available, absent } = examples[0];
  const alternate = available.plugOptions.find(
    (p) => p.plugDef.hash !== available.plugged?.plugDef.hash,
  )!;
  const { wishListRolls } = toWishList([
    [
      undefined,
      JSON.stringify({
        format: 'wishlist.v1',
        itemRolls: [
          {
            hash: item.hash,
            plugs: [[alternate.plugDef.hash], [absent.plugDef.hash]],
            tags: ['PvE'],
          },
        ],
      }),
    ],
  ]);
  const match = getInventoryWishListRoll(item, new Map([[item.hash, wishListRolls]]));
  expect(match).toBeUndefined();
  const comparison = compareWishListRolls(item, wishListRolls, defs)!;
  expect(comparison).toMatchObject({ matched: 1, total: 2 });
  expect(comparison.rows).toContainEqual(
    expect.objectContaining({
      state: 'available',
      recommended: alternate.plugDef.displayProperties.name,
    }),
  );
  expect(comparison.rows).toContainEqual(
    expect.objectContaining({
      state: 'missing',
      recommended: absent.plugDef.displayProperties.name,
    }),
  );
  const store = createStore(combineReducers({ wishLists, manifest }));
  store.dispatch(showWishListGrades(true));
  const view = render(
    <Provider store={store}>
      <WishListMatches item={item} comparison={comparison} />
    </Provider>,
  );
  expect(view.getByText('Closest roll / PvE')).toBeDefined();
  expect(view.queryByText('Thumbs Up')).toBeNull();
});

it('previews only owned choices from the same expanded target', async () => {
  const { item, traits } = await testWeapon();
  const pair = traits.map((p) => [p.hash]);
  const { wishListRolls } = toWishList([
    [
      undefined,
      JSON.stringify({
        format: 'wishlist.v1',
        itemRolls: [{ hash: item.hash, plugs: pair }],
      }),
    ],
  ]);
  const match = getInventoryWishListRoll(item, new Map([[item.hash, wishListRolls]]))!;
  const preview = previewMatch(match, {
    roll: match.roll,
    matched: 3,
    total: 5,
    rows: [
      { socketIndex: 1, state: 'missing', recommended: 'A' },
      { socketIndex: 2, state: 'available', recommended: 'B', ownedHash: 123 },
      { socketIndex: 'masterwork', state: 'missing', recommended: 'Range' },
    ],
  });
  expect(preview.selectedPerks).toEqual(new Map([...match.selectedPerks!, [2, 123]]));
  expect(preview.selectedPerks?.has(1)).toBe(false);
  expect(match.wishListPerks.has(123)).toBe(false);
});

it('only reads explicit masterwork labels with known stats', () => {
  expect(
    masterworkFromNotes('Recommended MW: Handling or Stability, with a targeting mod.'),
  ).toEqual([StatHashes.Handling, StatHashes.Stability]);
  expect(masterworkFromNotes('Recommended MW - Range.')).toEqual([StatHashes.Range]);
  expect(masterworkFromNotes('[MW: Reload/Handling]')).toEqual([
    StatHashes.ReloadSpeed,
    StatHashes.Handling,
  ]);
  expect(masterworkFromNotes('[MW: Any]')).toBeUndefined();
  expect(masterworkFromNotes('The range is good.')).toBeUndefined();
  expect(masterworkFromNotes('[MW: Range or unknown]')).toBeUndefined();
});

it('switches between sources that recommend the same perks without sharing their masterworks', async () => {
  const defs = await getTestDefinitions();
  const { item, traits, components, stat } = await testWeapon();
  const four = [...components, ...traits].map((p) => [p.hash]);
  const other = stat!.hash === StatHashes.Range ? StatHashes.Handling : StatHashes.Range;
  const guide = 'https://example.org/weapons/test-god-rolls/';
  function makeFile(name: string, mode: string, mw: number, description: string) {
    const row = { hash: item.hash, plugs: four, tags: [mode], description };
    return JSON.stringify({
      format: 'wishlist.v1',
      name,
      itemRolls: [row, { ...row, masterworkStats: [mw] }],
    });
  }
  const remote = toWishList([
    [builtInWishlists[0].url, makeFile('Community collection', 'PvP', stat!.hash, 'Trials')],
  ]);
  const local = {
    enabled: true,
    filename: 'guide.json',
    list: toWishList([[undefined, makeFile('Test guide', 'PvE', other, guide)]]),
  };
  const combined = combineWishLists(remote, local);
  const matches = getInventoryWishListRoll(
    item,
    new Map([[item.hash, combined.wishListRolls]]),
    undefined,
    combined.infos.map(sourceName),
  )!;
  const comparison = compareWishListRolls(item, combined.wishListRolls, defs, matches);
  const store = createStore(combineReducers({ wishLists, manifest }));
  store.dispatch(loadWishLists({ wishListAndInfo: remote }));
  store.dispatch(setLocalWishList(local));
  store.dispatch(showWishListGrades(true));
  store.dispatch(setD2Manifest(defs));
  const view = render(
    <Provider store={store}>
      <RatingIcon roll={matches} />
      <WishListMatches item={item} matches={matches.matches} comparison={comparison} />
    </Provider>,
  );
  expect(view.getByRole('button', { name: 'Voltron' }).getAttribute('aria-pressed')).toBe('true');
  expect(view.getByText('5/5')).toBeDefined();
  expect(view.queryByText('View guide')).toBeNull();
  expect(view.getByRole('img').title).toContain('Test guide - Excellent roll / PvE');
  fireEvent.click(view.getByRole('button', { name: 'Test guide' }));
  expect(view.getByText('4/5')).toBeDefined();
  expect(view.getByText(defs.Stat.get(other).displayProperties.name)).toBeDefined();
  expect(view.getByRole('link', { name: 'View guide' }).getAttribute('href')).toBe(guide);
  expect(view.queryByText('Trials')).toBeNull();
  fireEvent.click(view.getByRole('button', { name: 'Voltron' }));
  expect(view.getByText('5/5')).toBeDefined();
  expect(view.queryByText('4/5')).toBeNull();
});
