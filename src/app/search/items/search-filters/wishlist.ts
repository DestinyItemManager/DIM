import { tl } from 'app/i18next-t';
import { ItemFilterDefinition } from '../item-filter-types';
import { computeDupes, itemDupeID } from './dupes';
import { checkIfIsDupe } from './dupes-deprecated';

const modes = ['pve', 'pvp'];

type Context = Parameters<ItemFilterDefinition['filter']>[0];

function fromSource(name?: string, source?: string) {
  return !source || name?.toLowerCase().includes(source);
}

// A separate AND term requires another matching list. An OR of lists can be
// satisfied by any one of them. Never pull qualifiers from a negated branch.
function sourceFilters(context: Context) {
  const terms = (context.conjuncts ?? []).flatMap((condition) => {
    if (condition.op === 'filter') {
      return [[condition]];
    }
    if (condition.op === 'or' && condition.operands.every((op) => op.op === 'filter')) {
      return [condition.operands];
    }
    return [];
  });
  const sources = terms
    .filter((group) => group.every((t) => t.type === 'wishlistsource'))
    .map((group) => group.map((term) => term.args));
  return sources;
}

function wishlist(context: Context): ReturnType<ItemFilterDefinition['filter']> {
  const sources = sourceFilters(context);
  const activity = context.lhs === 'wishlist' ? context.filterValue : undefined;
  return (item) => {
    const hit = context.wishListFunction(item);
    if (!hit || hit.isUndesirable) {
      return false;
    }
    if (!activity) {
      return true;
    }
    const forActivity = (name?: string) =>
      hit.matches.some(
        (m) =>
          !m.isUndesirable &&
          fromSource(m.sourceName, name) &&
          m.tags?.some((tag) => tag.toLowerCase() === activity),
      );
    return sources.length ? sources.every((names) => names.some(forActivity)) : forActivity();
  };
}

const wishlistFilters: ItemFilterDefinition[] = [
  {
    keywords: 'wishlist',
    description: tl('Filter.Wishlist'),
    format: ['simple', 'query'],
    suggestions: modes,
    destinyVersion: 2,
    filter: wishlist,
  },
  {
    keywords: 'wishlistdupe',
    deprecated: true,
    description: tl('Filter.WishlistDupe'),
    destinyVersion: 2,
    filter: ({ wishListFunction, allItems }) => {
      const duplicates = computeDupes(allItems);
      return (item) => {
        const dupeId = itemDupeID(item);
        if (!checkIfIsDupe(duplicates, dupeId, item)) {
          return false;
        }
        const itemDupes = duplicates?.[dupeId];
        return itemDupes?.some((d) => {
          const roll = wishListFunction(d);
          return roll && !roll.isUndesirable;
        });
      };
    },
  },
  {
    keywords: 'wishlistsource',
    description: tl('Filter.WishlistSource'),
    format: 'freeform',
    destinyVersion: 2,
    filter: (context) => (item) =>
      context
        .wishListFunction(item)
        ?.matches.some(
          (match) => !match.isUndesirable && fromSource(match.sourceName, context.filterValue),
        ),
  },
  {
    keywords: 'wishlistnotes',
    description: tl('Filter.WishlistNotes'),
    format: 'freeform',
    destinyVersion: 2,
    filter:
      ({ wishListFunction, filterValue }) =>
      (item) =>
        wishListFunction(item)?.matches.some((match) =>
          match.notes?.toLocaleLowerCase().includes(filterValue),
        ),
  },
  {
    keywords: 'trashlist',
    description: tl('Filter.Trashlist'),
    destinyVersion: 2,
    filter:
      ({ wishListFunction }) =>
      (item) =>
        wishListFunction(item)?.isUndesirable,
  },
  {
    keywords: 'wishlistunknown',
    destinyVersion: 2,
    description: tl('Filter.WishlistUnknown'),
    filter:
      ({ wishListsByHash }) =>
      (item) =>
        !wishListsByHash.has(item.hash),
  },
  {
    keywords: 'wishlistable',
    destinyVersion: 2,
    description: tl('Filter.WishlistEnabled'),
    filter: () => (item) => item.wishListEnabled,
  },
];

export default wishlistFilters;
