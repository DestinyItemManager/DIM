import { createAction } from 'typesafe-actions';
import { LocalWishList, WishListAndInfo } from './types';

export const loadWishLists = createAction('wishlists/LOAD')<{
  wishListAndInfo: WishListAndInfo;
  // Defaults to "now" but can be set if we're loading from IndexedDB
  lastFetched?: Date;
}>();

export const clearWishLists = createAction('wishlists/CLEAR')();

export const setLocalWishList = createAction('wishlists/LOCAL')<LocalWishList | null>();

export const touchWishLists = createAction('wishlists/TOUCH')();

export const showWishListGrades = createAction('wishlists/SHOW_GRADES')<boolean>();
