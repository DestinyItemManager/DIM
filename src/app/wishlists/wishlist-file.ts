import { emptySet } from 'app/utils/empty';
import { timer, warnLog } from 'app/utils/log';
import { activityTags } from './activity-tags';
import { legacyGroups, wishListRollKey } from './roll-model';
import { DimWishList, WishListAndInfo, WishListInfo, WishListRoll } from './types';
import { JsonWishList, parseWishListSource } from './wishlist-json';

const TAG = 'wishlist';

/**
 * The title should follow the following format:
 * title:This Is My Source File Title.
 */
const titleLabel = /^@?title:(.+)$/;
/**
 * The description should follow the following format:
 * description:This Is My Source File Description And Maybe It Is Longer.
 */
const descriptionLabel = /^@?description:(.+)$/;
/**
 * Notes apply to all rolls until an empty line or comment.
 */
const notesLabel = '//notes:';

/**
 * Merge text and JSON lists, keeping each source's recommendations distinct.
 */
export function toWishList(
  files: [url: string | undefined, contents: string | JsonWishList][],
): WishListAndInfo {
  const stopTimer = timer(TAG, 'Parse wish list');
  try {
    const wishList: WishListAndInfo = {
      wishListRolls: [],
      infos: [],
    };

    for (const [url, fileText] of files) {
      const seen = new Set<string>();
      // Thousands of rolls can share a long curator note. Keep it out of the
      // per-roll keys, without treating distinct notes as duplicate opinions.
      const strings = new Map<string, number>();
      function stringId(value: string) {
        const existing = strings.get(value);
        if (existing !== undefined) {
          return existing;
        }
        const id = strings.size;
        strings.set(value, id);
        return id;
      }
      const info: WishListInfo = {
        url,
        title: undefined,
        description: undefined,
        numRolls: 0,
        dupeRolls: 0,
      };
      const add = (roll: WishListRoll) => {
        roll.sourceWishListIndex = wishList.infos.length;
        const rollHash = wishListRollKey(roll, stringId);
        if (seen.has(rollHash)) {
          info.dupeRolls++;
        } else {
          seen.add(rollHash);
          wishList.wishListRolls.push(roll);
          info.numRolls++;
        }
      };
      const source = typeof fileText === 'string' ? parseWishListSource(fileText) : fileText;
      if (typeof source === 'string') {
        parseText(source, info, add);
      } else if (source) {
        Object.assign(info, source.info);
        for (const roll of source.rolls) {
          add({ ...roll, title: roll.title ?? info.title, description: info.description });
        }
      }
      if (info.dupeRolls > 0) {
        warnLog(TAG, 'Discarded', info.dupeRolls, 'duplicate rolls from wish list', url);
      }
      wishList.infos.push(info);
    }
    return wishList;
  } finally {
    stopTimer();
  }
}

function parseText(fileText: string, info: WishListInfo, add: (roll: WishListRoll) => void) {
  let blockNotes: string | undefined = undefined;
  let blockTags: string[][] | undefined;
  let title: string | undefined = undefined;
  let description: string | undefined = undefined;
  let match: RegExpExecArray | null;
  const lines = fileText.split(/\r?\n/);
  for (const rawLine of lines) {
    // Some Voltron authors end their notes with " tags:pve" or "| tags:mkb,pvp".
    // Only treat a trailing activity tag list as metadata when the pipe is missing.
    const line = rawLine.includes('notes:')
      ? rawLine.replace(/[ \t]tags:((?:[\w+-]+, *)*(?:pve|pvp)(?:, *[\w+-]+)*) *$/i, '|tags:$1')
      : rawLine;
    if (line.startsWith(notesLabel)) {
      blockNotes = parseBlockNoteLine(line);
      blockTags = parseTags(line);
    } else if (line.length === 0 || line.startsWith('//')) {
      // Empty lines and comments reset the block note
      blockNotes = undefined;
      blockTags = undefined;
    } else if ((match = titleLabel.exec(line))) {
      title = match[1];
      if (!info.title) {
        info.title = title.trim();
      }
    } else if ((match = descriptionLabel.exec(line))) {
      description = match[1].trim();
      if (!info.description) {
        info.description = description;
      }
    } else {
      const roll =
        toDimWishListRoll(line, blockNotes) ||
        toBansheeWishListRoll(line, blockNotes) ||
        toDtrWishListRoll(line, blockNotes);

      if (roll) {
        const tags = parseTags(line) ?? (line.includes('#notes:') ? undefined : blockTags);
        roll.title = title;
        roll.description = description;
        if (tags?.length) {
          roll.tags = tags[0];
        }
        add(roll);
        if (tags?.[1]) {
          add({ ...roll, tags: tags[1] });
        }
      }
    }
  }
}

/** Curators use both spaces and commas between tags. */
function parseTags(line: string) {
  const tags = /\|\s*tags:([^|]+)/i
    .exec(line)?.[1]
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);
  return tags?.length ? activityTags(tags) : undefined;
}

function expectedMatchResultsLength(matchResults: RegExpMatchArray): boolean {
  return matchResults.length === 4;
}

const blockNoteLineRegex = /^\/\/notes:(?<blockNotes>[^|]*)/;

/** Parse out notes from a line */
function parseBlockNoteLine(blockNoteLine: string): string | undefined {
  const blockMatchResults = blockNoteLineRegex.exec(blockNoteLine);
  return blockMatchResults?.groups?.blockNotes;
}

function getPerks(matchResults: RegExpMatchArray): Set<number> {
  if (matchResults.groups?.itemPerks === undefined) {
    return emptySet<number>();
  }

  const split = matchResults[2].split(',');

  const s = new Set<number>();
  for (const perkHash of split) {
    const n = Number(perkHash);
    if (n > 0) {
      s.add(n);
    }
  }

  return s;
}

function getNotes(matchResults: RegExpMatchArray, blockNotes?: string): string | undefined {
  const notes =
    matchResults.groups?.wishListNotes && matchResults.groups.wishListNotes.length > 1
      ? matchResults.groups.wishListNotes
      : blockNotes;
  return notes?.replace(/\\n/g, '\n');
}

function getItemHash(matchResults: RegExpMatchArray): number {
  if (!matchResults.groups) {
    return 0;
  }

  return Number(matchResults.groups.itemHash);
}

const dtrTextLineRegex =
  /^https:\/\/destinytracker\.com\/destiny-2\/db\/items\/(?<itemHash>\d+)\D*perks=(?<itemPerks>[\d,]*)(?:#notes:)?(?<wishListNotes>[^|]*)/;
function toDtrWishListRoll(dtrTextLine: string, blockNotes?: string): WishListRoll | null {
  const matchResults = dtrTextLineRegex.exec(dtrTextLine);

  if (!matchResults || !expectedMatchResultsLength(matchResults)) {
    return null;
  }

  const itemHash = getItemHash(matchResults);
  const recommendedPerks = getPerks(matchResults);
  const notes = getNotes(matchResults, blockNotes);

  return {
    itemHash,
    recommendedPerks,
    plugs: legacyGroups(recommendedPerks, false),
    isExpertMode: false,
    notes,
  };
}

const bansheeTextLineRegex =
  /^https:\/\/banshee-44\.com\/\?weapon=(?<itemHash>\d.+)&socketEntries=(?<itemPerks>[\d,]*)(?:#notes:)?(?<wishListNotes>[^|]*)/;

/** Translate a single banshee-44.com URL -> WishListRoll. */
function toBansheeWishListRoll(bansheeTextLine: string, blockNotes?: string): WishListRoll | null {
  const matchResults = bansheeTextLineRegex.exec(bansheeTextLine);

  if (!matchResults || !expectedMatchResultsLength(matchResults)) {
    return null;
  }

  const itemHash = getItemHash(matchResults);
  const recommendedPerks = getPerks(matchResults);
  const notes = getNotes(matchResults, blockNotes);

  return {
    itemHash,
    recommendedPerks,
    plugs: legacyGroups(recommendedPerks, false),
    isExpertMode: false,
    notes,
  };
}

const textLineRegex =
  /^dimwishlist:item=(?<itemHash>-?\d+)(?:&perks=)?(?<itemPerks>[\d,]*)(?:#notes:)?(?<wishListNotes>[^|]*)/;
function toDimWishListRoll(textLine: string, blockNotes?: string): WishListRoll | null {
  const matchResults = textLineRegex.exec(textLine);

  if (!matchResults || !expectedMatchResultsLength(matchResults)) {
    return null;
  }

  let itemHash = getItemHash(matchResults);
  const isUndesirable = itemHash < 0 && itemHash !== DimWishList.WildcardItemId;
  const recommendedPerks = getPerks(matchResults);
  const notes = getNotes(matchResults, blockNotes);

  if (isUndesirable && itemHash !== DimWishList.WildcardItemId) {
    itemHash = Math.abs(itemHash);
  }

  return {
    itemHash,
    recommendedPerks,
    plugs: legacyGroups(recommendedPerks, true),
    isExpertMode: true,
    notes,
    isUndesirable,
  };
}
