import { fireEvent, render } from '@testing-library/react';
import { manifest } from 'app/manifest/reducer';
import { PlugCategoryHashes } from 'data/d2/generated-enums';
import { Provider } from 'react-redux';
import { combineReducers, legacy_createStore as createStore } from 'redux';
// eslint-disable-next-line no-restricted-imports -- The test override only matches .test.ts files.
import { getTestStores, setupi18n } from 'testing/test-utils';
import WishListMatches from './WishListMatches';
import { loadWishLists } from './actions';
import { wishLists } from './reducer';
import { toWishList } from './wishlist-file';
import { getInventoryWishListRoll } from './wishlists';

beforeAll(setupi18n);

it('keeps tags and notes with each matching source', async () => {
  const item = (await getTestStores())
    .flatMap((s) => s.items)
    .find(
      (i) =>
        i.bucket.inWeapons &&
        i.sockets?.allSockets.some(
          (s) => s.plugged?.plugDef.plug.plugCategoryHash === PlugCategoryHashes.Frames,
        ),
    )!;
  const perk = item.sockets!.allSockets.find(
    (s) => s.plugged?.plugDef.plug.plugCategoryHash === PlugCategoryHashes.Frames,
  )!.plugged!.plugDef;
  const row = `dimwishlist:item=${item.hash}&perks=${perk.hash}#notes:`;
  const wishListAndInfo = toWishList([
    [undefined, `title:First\n${row}Raids|tags:PvE\n${row}Trials|tags:PvP`],
    [undefined, `title:Second\n${row}Another opinion|tags:PvP`],
  ]);
  const hit = getInventoryWishListRoll(
    item,
    new Map([[item.hash, wishListAndInfo.wishListRolls]]),
  )!;
  expect(hit.notes).toBe('Raids');
  const store = createStore(combineReducers({ wishLists, manifest }));
  store.dispatch(loadWishLists({ wishListAndInfo }));
  const view = render(
    <Provider store={store}>
      <WishListMatches item={item} matches={hit.matches} />
    </Provider>,
  );
  expect(view.getByText('Raids')).toBeDefined();
  expect(view.container.textContent).toContain(perk.displayProperties.name);
  fireEvent.click(view.getByText('1 more match'));
  expect(view.getByText('Trials')).toBeDefined();
  fireEvent.click(view.getByRole('button', { name: 'Second' }));
  expect(view.getByText('Another opinion')).toBeDefined();
  expect(view.queryByText('Raids')).toBeNull();
  expect(view.getByText('PvP')).toBeDefined();
});
