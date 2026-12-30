import { set } from 'app/storage/idb-keyval';
import { StoreObserver } from 'app/store/observerMiddleware';
import { errorLog } from 'app/utils/log';
import { WishListsState } from './reducer';
import { packWishList } from './wishlist-cache';

export function createWishlistObserver(): StoreObserver<WishListsState> {
  return {
    id: 'wish-list-observer',
    getObserved: (rootState) => rootState.wishLists,
    sideEffect: ({ current }) => {
      if (current.loaded) {
        set('wishlist', {
          wishListAndInfo: packWishList(current.wishListAndInfo),
          lastFetched: current.lastFetched,
        }).catch((error) => errorLog('wishlist', 'Unable to cache wish lists', error));
      }
    },
  };
}
