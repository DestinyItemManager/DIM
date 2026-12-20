import { toHttpStatusError } from 'app/bungie-api/http-client';
import { settingsSelector } from 'app/dim-api/selectors';
import { t } from 'app/i18next-t';
import { showNotification } from 'app/notifications/notifications';
import { setSettingAction } from 'app/settings/actions';
import { settingsReady } from 'app/settings/settings';
import { get, set } from 'app/storage/idb-keyval';
import { ThunkResult } from 'app/store/types';
import { errorMessage } from 'app/utils/errors';
import { errorLog, infoLog } from 'app/utils/log';
import { isEqual, once } from 'es-toolkit';
import { clearWishLists, loadWishLists, setLocalWishList, touchWishLists } from './actions';
import { upgradeStoredRoll } from './roll-model';
import { wishListsSelector } from './selectors';
import { LocalWishList, WishListAndInfo } from './types';
import { validateWishListURLs } from './utils';
import { packWishList, StoredWishList, unpackWishList } from './wishlist-cache';
import { toWishList } from './wishlist-file';
import { loadWishListSources } from './wishlist-sources';

interface CachedState {
  wishListAndInfo: StoredWishList | WishListAndInfo;
  lastFetched?: Date;
}

type CachedFile = Omit<LocalWishList, 'list'> & { list: StoredWishList | WishListAndInfo };

export function readCachedFile(file: CachedFile | null | undefined) {
  return file ? { ...file, list: unpackWishList(file.list) } : null;
}

const TAG = 'wishlist';
export const localKey = 'wishlist-local';

export function saveLocalWishList(file: LocalWishList | null): ThunkResult {
  return async (dispatch) => {
    try {
      // Keep this separate so a toggle never rewrites the much larger remote cache.
      await set(localKey, file && { ...file, list: packWishList(file.list) });
      dispatch(setLocalWishList(file));
    } catch (e) {
      showNotification({
        type: 'error',
        title: t('WishListRoll.Header'),
        body: t('WishListRoll.LocalSaveError', { error: errorMessage(e) }),
      });
    }
  };
}

function hoursAgo(dateToCheck?: Date): number {
  if (!(dateToCheck instanceof Date)) {
    return 99999;
  }

  return (Date.now() - dateToCheck.getTime()) / (1000 * 60 * 60);
}

// A settings change supersedes an earlier request. An automatic check must
// never supersede a user's choice while the new list is downloading.
let activeRequest: symbol | undefined;

export function fetchWishList(newWishlistSource?: string, manualRefresh?: boolean): ThunkResult {
  return async (dispatch) => {
    if (newWishlistSource === undefined && activeRequest) {
      return;
    }
    const request = Symbol();
    activeRequest = request;
    try {
      await dispatch(refreshWishLists(request, newWishlistSource, manualRefresh));
    } finally {
      if (activeRequest === request) {
        activeRequest = undefined;
      }
    }
  };
}

function refreshWishLists(
  request: symbol,
  newWishlistSource?: string,
  manualRefresh?: boolean,
): ThunkResult {
  return async (dispatch, getState) => {
    await dispatch(loadWishListAndInfoFromIndexedDB());
    await settingsReady;

    const existingWishListSource = settingsSelector(getState()).wishListSource;

    if (request !== activeRequest) {
      return;
    }
    const wishlistToFetch = newWishlistSource ?? existingWishListSource;
    const { lastFetched: wishListLastUpdated, wishListAndInfo: loadedWishList } =
      wishListsSelector(getState());
    if (!wishlistToFetch) {
      // The synced setting may have been cleared on another device.
      if (existingWishListSource || loadedWishList.wishListRolls.length) {
        dispatch(clearWishLists());
      }
      return;
    }

    const wishListURLsChanged =
      loadedWishList.source !== undefined && loadedWishList.source !== wishlistToFetch;

    // Throttle updates if:
    if (
      // this isn't a settings update, and
      !newWishlistSource &&
      // if the intended fetch target is already the source of the loaded list
      !wishListURLsChanged &&
      // we already checked the wishlist today
      hoursAgo(wishListLastUpdated) < 24
    ) {
      return;
    }

    // Pipe | separated URLs
    const wishlistUrlsToFetch = validateWishListURLs(wishlistToFetch);
    const { files, invalidInclude } = await loadWishListSources(
      wishlistUrlsToFetch,
      async (url, isInclude) => {
        const res = await fetch(
          url,
          isInclude ? { credentials: 'omit', redirect: 'error' } : undefined,
        );
        if (res.status < 200 || res.status >= 300) {
          throw await toHttpStatusError(res);
        }
        return res.text();
      },
      (url, error) => {
        showNotification({
          type: 'warning',
          title: t('WishListRoll.Header'),
          body: t('WishListRoll.ImportError', { url, error: errorMessage(error) }),
        });
        errorLog(TAG, 'Unable to load wish list', url, error);
      },
    );
    // Clearing the lists replaces wishListAndInfo, even if the URL was empty.
    if (
      request !== activeRequest ||
      settingsSelector(getState()).wishListSource !== existingWishListSource ||
      wishListsSelector(getState()).wishListAndInfo !== loadedWishList
    ) {
      return;
    }
    if (invalidInclude) {
      showNotification({
        type: 'warning',
        title: t('WishListRoll.Header'),
        body: t('WishListRoll.InvalidInclude'),
      });
    }
    if (!files.length) {
      return;
    }

    const wishListAndInfo = toWishList(files);
    wishListAndInfo.source = wishlistToFetch;
    if (newWishlistSource && wishListAndInfo.wishListRolls.length) {
      dispatch(setSettingAction('wishListSource', newWishlistSource));
    }

    // Tags, notes and recommended perk groups can change without changing the roll count.
    if (manualRefresh || !isEqual(loadedWishList, wishListAndInfo)) {
      await dispatch(transformAndStoreWishList(wishListAndInfo));
    } else {
      infoLog(TAG, 'Refreshed wishlist, but it matched the one we already have');
      dispatch(touchWishLists());
    }
  };
}

export function transformAndStoreWishList(wishListAndInfo: WishListAndInfo): ThunkResult {
  return async (dispatch) => {
    if (wishListAndInfo.wishListRolls.length > 0) {
      dispatch(loadWishLists({ wishListAndInfo }));
    } else {
      showNotification({
        type: 'warning',
        title: t('WishListRoll.Header'),
        body: t('WishListRoll.ImportFailed'),
      });
    }
  };
}

function loadWishListAndInfoFromIndexedDB(): ThunkResult {
  return async (dispatch, getState) => {
    const state = getState().wishLists;
    if (state.loaded && state.localFile !== undefined) {
      return;
    }

    try {
      // A damaged remote cache must not prevent a valid local file from loading.
      const [wishListState, local] = await Promise.all([
        state.loaded ? undefined : readOnlineCache(),
        state.localFile === undefined ? readLocalCache() : undefined,
      ]);
      const stored = wishListState?.wishListAndInfo;
      // Before separate storage, an imported file occupied the remote cache slot.
      const legacyFile =
        stored?.wishListRolls.length &&
        !stored.source &&
        stored.infos.length === 1 &&
        !stored.infos[0].url;
      if (getState().wishLists.localFile === undefined) {
        if (legacyFile && local === undefined) {
          await dispatch(
            saveLocalWishList({
              list: {
                ...stored,
                wishListRolls: stored.wishListRolls.filter(Boolean).map(upgradeStoredRoll),
              },
              filename: stored.infos[0].title || t('WishListRoll.Untitled'),
              enabled: true,
            }),
          );
        } else {
          dispatch(setLocalWishList(local ?? null));
        }
      }
      if (legacyFile) {
        return;
      }

      if (getState().wishLists.loaded) {
        return;
      }

      // Previously we didn't save the URLs together with the source info,
      // but we want this now.
      if (wishListState?.wishListAndInfo.source) {
        const urls = once(() => validateWishListURLs(wishListState.wishListAndInfo.source!));
        for (const [idx, entry] of wishListState.wishListAndInfo.infos.entries()) {
          if (entry.url === undefined) {
            entry.url = urls()[idx];
          }
        }
      }

      if (wishListState?.wishListAndInfo?.wishListRolls?.length) {
        dispatch(loadWishLists(wishListState));
      }
    } catch (e) {
      errorLog(TAG, 'unable to load wishlists from IDB', e);
    }
  };
}

async function readOnlineCache() {
  try {
    const cached = await get<CachedState>('wishlist');
    if (cached?.wishListAndInfo) {
      return { ...cached, wishListAndInfo: unpackWishList(cached.wishListAndInfo) };
    }
  } catch (e) {
    errorLog(TAG, 'Unable to load online wish lists', e);
  }
}

async function readLocalCache() {
  try {
    const file = await get<CachedFile | null | undefined>(localKey);
    return file === undefined ? undefined : readCachedFile(file);
  } catch (e) {
    errorLog(TAG, 'Unable to load the imported wish list', e);
    return null;
  }
}
