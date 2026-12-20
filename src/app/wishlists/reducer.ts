import { Reducer } from 'redux';
import { ActionType, getType } from 'typesafe-actions';
import * as actions from './actions';
import { upgradeStoredRoll } from './roll-model';
import { LocalWishList, WishListAndInfo } from './types';

export interface WishListsState {
  loaded: boolean;
  showGrades: boolean;
  // Undefined until the local file has been read from IndexedDB.
  localFile?: LocalWishList | null;
  wishListAndInfo: WishListAndInfo;
  lastFetched?: Date;
}

export type WishListAction = ActionType<typeof actions>;

export const gradesStorageKey = 'dim-show-wish-list-grades';

const initialState: WishListsState = {
  loaded: false,
  showGrades: localStorage.getItem(gradesStorageKey) === 'true',
  wishListAndInfo: { infos: [], wishListRolls: [] },
  lastFetched: undefined,
};

export const wishLists: Reducer<WishListsState, WishListAction> = (
  state: WishListsState = initialState,
  action: WishListAction,
): WishListsState => {
  switch (action.type) {
    case getType(actions.setLocalWishList):
      return {
        ...state,
        localFile: action.payload,
      };
    case getType(actions.showWishListGrades):
      return { ...state, showGrades: action.payload };
    case getType(actions.loadWishLists):
      return {
        ...state,
        wishListAndInfo: {
          ...initialState.wishListAndInfo,
          ...action.payload.wishListAndInfo,
          wishListRolls: action.payload.wishListAndInfo.wishListRolls
            .filter(Boolean)
            .map(upgradeStoredRoll),
        },
        loaded: true,
        lastFetched: action.payload.lastFetched || new Date(),
      };
    case getType(actions.clearWishLists): {
      return {
        ...state,
        wishListAndInfo: {
          infos: [],
          wishListRolls: [],
          source: '',
        },
        lastFetched: undefined,
        loaded: true,
      };
    }
    case getType(actions.touchWishLists): {
      return {
        ...state,
        lastFetched: new Date(),
      };
    }
    default:
      return state;
  }
};
