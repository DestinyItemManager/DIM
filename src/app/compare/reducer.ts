import { t } from 'app/i18next-t';
import { DimItem } from 'app/inventory/item-types';
import { showNotification } from 'app/notifications/notifications';
import { getSelectionTree } from 'app/organizer/ItemTypeSelector';
import {
  canonicalizeQuery,
  parseQuery,
  QueryAST,
  quoteFilterString,
} from 'app/search/query-parser';
import { getSpecialtySocketMetadata, isD1Item } from 'app/utils/item-utils';
import { getArmorArchetype } from 'app/utils/socket-utils';
import { ItemCategoryHashes, PlugCategoryHashes } from 'data/d2/generated-enums';
import { ActionType, getType, Reducer } from 'typesafe-actions';
import * as actions from './actions';
import { compareNameQuery, stripAdept } from './compare-utils';

export interface CompareSession {
  /**
   * A list of itemCategoryHashes must be provided in order to limit the type of items which can be compared.
   * This list should match the item category drill-down from Organizer's ItemTypeSelector.
   */
  readonly itemCategoryHashes: ItemCategoryHashes[];
  /**
   * The query further filters the items to be shown. Since this query is modified
   * when adding or removing items, external queries must be parenthesized first
   * to avoid modifications binding to single filters within the original query.
   */
  readonly query: string;

  /**
   * The instance ID of the first item added to compare, so we can highlight it.
   */
  readonly initialItemId?: string;

  /**
   * The ID of the character (if any) whose vendor response we should intermingle with owned items
   */
  readonly vendorCharacterId?: string;

  // TODO: Query history to offer back/forward navigation within compare sessions?
}

export interface CompareState {
  /**
   * This is set if the compare screen is shown. It contains the minimal state required to show the compare screen.
   * This is in Redux because it can be manipulated from all over the app.
   */
  readonly session?: CompareSession;
}

export type CompareAction = ActionType<typeof actions>;

const initialState: CompareState = {};

// TODO: how to determine the itemCategory? reverse index of organizer leaves?
export const compare: Reducer<CompareState, CompareAction> = (
  state: CompareState = initialState,
  action: CompareAction,
): CompareState => {
  switch (action.type) {
    case getType(actions.addCompareItem):
      return addCompareItem(state, action.payload);

    case getType(actions.removeCompareItem):
      return removeCompareItem(state, action.payload);

    case getType(actions.endCompareSession):
      return {
        ...state,
        session: undefined,
      };

    case getType(actions.updateCompareQuery): {
      if (!state.session) {
        throw new Error("Programmer error: Can't update query with no session");
      }
      return {
        ...state,
        session: {
          ...state.session,
          query: action.payload ? `(${action.payload})` : '',
        },
      };
    }

    case getType(actions.compareFilteredItems):
      return compareFilteredItems(
        state,
        action.payload.query,
        action.payload.filteredItems,
        action.payload.initialItem,
      );

    case getType(actions.compareSelectedItems):
      return compareSelectedItems(state, action.payload);

    default:
      return state;
  }
};

// TODO: better query editing tools
// TODO: extract some of this into shared functions w/ the compare screen?
// TODO: some way to just compare that one item? shift-click? highlight the original item?
function addCompareItem(state: CompareState, item: DimItem): CompareState {
  if (state.session) {
    // Add to an existing session

    // Validate that item category matches what we have open
    if (!state.session.itemCategoryHashes.every((h) => item.itemCategoryHashes.includes(h))) {
      // TODO: throw error instead?
      showNotification({
        type: 'warning',
        title: item.name,
        body: t('Compare.Error.Unmatched'),
      });
      return state;
    }

    // The parser lowercases queries, so compare IDs in lowercase
    const itemId = item.id.toLowerCase();
    const parts = splitCompareQuery(state.session.query);

    let newQuery: string;
    if (parts.excludedIds.includes(itemId)) {
      // Undo an earlier removal
      newQuery = buildCompareQuery({
        ...parts,
        excludedIds: parts.excludedIds.filter((id) => id !== itemId),
      });
    } else if (parts.includedIds.includes(itemId)) {
      // Don't just keep adding them
      return state;
    } else {
      newQuery = buildCompareQuery({ ...parts, includedIds: [itemId, ...parts.includedIds] });
    }

    return {
      ...state,
      session: {
        ...state.session,
        query: newQuery,
      },
    };
  } else {
    // Start a new session
    const itemCategoryHashes = getItemCategoryHashesFromExampleItem(item);

    const itemNameQuery = initialCompareQuery(item);

    const vendorCharacterId = item.vendor?.characterId;

    return {
      ...state,
      session: {
        query: `(${itemNameQuery})`,
        itemCategoryHashes,
        initialItemId: item.id,
        vendorCharacterId,
      },
    };
  }
}

function initialCompareQuery(item: DimItem) {
  if (isD1Item(item) || !item.bucket.inArmor || item.isExotic) {
    // D1 items, weapons, and exotic armor match by name
    if (item.bucket.inWeapons && stripAdept(item.name) !== item.name.trim()) {
      // Opening a variant stays narrow; the Name button can expand its family.
      return `exactname:${quoteFilterString(item.name)}`;
    }
    return compareNameQuery(item);
  } else {
    // For D2 armor, we match by rarity, intrinsic and interesting mod sockets
    const factors = [/* `is:${item.rarity.toLowerCase()}` */];

    const intrinsicSocket = item.sockets?.allSockets.find(
      (socket) =>
        socket.plugged?.plugDef.plug.plugCategoryHash === PlugCategoryHashes.Intrinsics &&
        socket.plugged.plugDef.displayProperties.name,
    );
    if (intrinsicSocket) {
      const intrinsicName = intrinsicSocket.plugged!.plugDef.displayProperties.name;
      factors.push(`exactperk:${quoteFilterString(intrinsicName)}`);
    }

    const modSlotMetadata = getSpecialtySocketMetadata(item);

    if (modSlotMetadata) {
      factors.push(`modslot:${modSlotMetadata.slotTag}`);
    }

    const archetype = getArmorArchetype(item);
    if (archetype) {
      factors.push(`perk:${quoteFilterString(archetype.displayProperties.name)}`);
    }

    if (factors.length === 0) {
      factors.push(compareNameQuery(item));
    }

    return factors.join(' ');
  }
}

function removeCompareItem(state: CompareState, item: DimItem): CompareState {
  if (!state.session) {
    throw new Error("Programmer error: Can't remove item with no session");
  }

  // The parser lowercases queries, so compare IDs in lowercase
  const itemId = item.id.toLowerCase();
  const parts = splitCompareQuery(state.session.query);
  const newQuery = buildCompareQuery(
    parts.includedIds.includes(itemId)
      ? // Undo an earlier addition
        { ...parts, includedIds: parts.includedIds.filter((id) => id !== itemId) }
      : { ...parts, excludedIds: [...parts.excludedIds, itemId] },
  );

  return {
    ...state,
    session: {
      ...state.session,
      query: newQuery,
    },
  };
}

function compareFilteredItems(
  state: CompareState,
  query: string,
  filteredItems: DimItem[],
  /** The first item added to compare, so we can highlight it. */
  initialItem: DimItem | undefined,
): CompareState {
  if (state.session) {
    return state;
  }

  const itemCategoryHashes = getItemCategoryHashesFromExampleItem(filteredItems[0]);

  return {
    ...state,
    session: {
      query: query,
      itemCategoryHashes,
      initialItemId: initialItem?.id,
      vendorCharacterId: initialItem?.vendor?.characterId,
    },
  };
}

function compareSelectedItems(state: CompareState, items: DimItem[]) {
  if (state.session || !items.length) {
    return state;
  }

  const itemCategoryHashes = getItemCategoryHashesFromExampleItem(items[0]);
  const itemIds = items.map((i) => `id:${i.id}`);
  return {
    ...state,
    session: {
      query: `(${itemIds.join(' or ')})`,
      itemCategoryHashes,
    },
  };
}

function getItemCategoryHashesFromExampleItem(item: DimItem) {
  // This isn't right for armor
  // TODO: OK we might need a thunk so we can make decisions based on manifest state
  //       For now just assume the last category is the most specific?

  const itemSelectionTree = getSelectionTree(item.destinyVersion);

  const hashes: number[] = [];

  // Dive two layers down (weapons/armor => type)
  for (const node of itemSelectionTree.subCategories!) {
    if (node.itemCategoryHash && item.itemCategoryHashes.includes(node.itemCategoryHash)) {
      hashes.push(node.itemCategoryHash);
      if (node.subCategories) {
        for (const subNode of node.subCategories) {
          if (
            subNode.itemCategoryHash &&
            item.itemCategoryHashes.includes(subNode.itemCategoryHash)
          ) {
            hashes.push(subNode.itemCategoryHash);
            break;
          }
        }
      }
      break;
    }
  }

  if (hashes.length === 0) {
    hashes.push(item.itemCategoryHashes[0]);
  }

  return hashes;
}

// TODO: observe state and reflect in URL params?

/** A compare session's query, split into the parts that adding and removing items edit. */
interface CompareQueryParts {
  /** Items added to the session with `id:` */
  includedIds: string[];
  /** Items removed from the session with `-id:` */
  excludedIds: string[];
  /** The rest of the query, as operands of an `or` */
  rest: QueryAST[];
  comment?: string;
}

/**
 * Adding and removing items keeps a compare session's query in the shape
 * `(id:A or id:B or <rest>) -id:C -id:D`: the items added to the session, the session's original
 * query, and the items removed from it. Pull those apart so we can match item IDs exactly rather
 * than as substrings of the query, then rebuild the query with buildCompareQuery.
 *
 * This only looks at those two levels: `-id:` terms directly in the top-level `and`, and `id:`
 * terms directly in the `or` under it. Dropping one of those only changes whether that one item
 * matches. An ID anywhere else, such as in a search the session started from (`exactname:foo id:12`),
 * stays part of `rest`, because dropping it could change what the rest of the query matches.
 */
function splitCompareQuery(query: string): CompareQueryParts {
  const ast = parseQuery(query);
  const andOperands = ast.op === 'and' ? ast.operands : [ast];

  const excludedIds: string[] = [];
  const restOfAnd: QueryAST[] = [];
  for (const operand of andOperands) {
    const id = operand.op === 'not' ? idFilterValue(operand.operand) : undefined;
    if (id !== undefined) {
      excludedIds.push(id);
    } else {
      restOfAnd.push(operand);
    }
  }

  const core: QueryAST | undefined =
    restOfAnd.length > 1
      ? { op: 'and', operands: restOfAnd, startIndex: 0, length: 0 }
      : restOfAnd[0];
  const orOperands = !core || core.op === 'noop' ? [] : core.op === 'or' ? core.operands : [core];

  const includedIds: string[] = [];
  const rest: QueryAST[] = [];
  for (const operand of orOperands) {
    const id = idFilterValue(operand);
    if (id !== undefined) {
      includedIds.push(id);
    } else {
      rest.push(operand);
    }
  }

  return { includedIds, excludedIds, rest, comment: ast.comment };
}

/** Rebuild the query from the parts splitCompareQuery returned, in the same shape. */
function buildCompareQuery({ includedIds, excludedIds, rest, comment }: CompareQueryParts) {
  // Added items go in an `or` with the original query, and removed items are `and`ed onto that.
  const orOperands = [...includedIds.map(idFilter), ...rest];
  const andOperands: QueryAST[] = excludedIds.map((id) => ({
    op: 'not',
    operand: idFilter(id),
    startIndex: 0,
    length: 0,
  }));
  if (orOperands.length > 1) {
    andOperands.unshift({ op: 'or', operands: orOperands, startIndex: 0, length: 0 });
  } else if (orOperands.length === 1) {
    andOperands.unshift(orOperands[0]);
  }
  const ast: QueryAST =
    andOperands.length === 1
      ? { ...andOperands[0] }
      : { op: 'and', operands: andOperands, startIndex: 0, length: 0 };
  ast.comment = comment;
  return canonicalizeQuery(ast);
}

/** canonicalizeQuery quotes the ID if it needs it, since vendor item IDs can contain complex characters. */
function idFilter(id: string): QueryAST {
  return { op: 'filter', type: 'id', args: id, startIndex: 0, length: 0 };
}

function idFilterValue(ast: QueryAST) {
  return ast.op === 'filter' && ast.type === 'id' ? ast.args : undefined;
}
