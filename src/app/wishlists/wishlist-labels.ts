import { LocalWishList, WishListAndInfo, WishListInfo } from './types';
import { builtInWishlists } from './utils';

/** Keep source indexes stable for the remote cache. Only reindex the local file. */
export function combineWishLists(
  remote: WishListAndInfo,
  local: LocalWishList | null | undefined,
): WishListAndInfo {
  if (!local?.enabled) {
    return remote;
  }
  const offset = remote.infos.length;
  return {
    infos: [
      ...remote.infos,
      ...local.list.infos.map((info) => ({ ...info, title: info.title || local.filename })),
    ],
    wishListRolls: remote.wishListRolls.concat(
      local.list.wishListRolls.map((roll) => ({
        ...roll,
        sourceWishListIndex: offset + (roll.sourceWishListIndex ?? 0),
      })),
    ),
  };
}

// A note consisting solely of an HTTPS URL is a link, not a paragraph.
export function guideLink(notes?: string) {
  return notes && /^https:\/\/[a-z0-9.-]+\/[\w./-]+$/i.test(notes) ? notes : undefined;
}

export function sourceName(info: WishListInfo) {
  const builtin = builtInWishlists.find((source) => source.url === info.url);
  if (builtin) {
    return builtin.shortName;
  }
  return info.title || info.url?.split('/').at(-1) || info.url || '';
}
