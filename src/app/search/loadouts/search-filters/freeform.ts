import { D2ManifestDefinitions } from 'app/destiny2/d2-definitions';
import { t, tl } from 'app/i18next-t';
import { DimItem } from 'app/inventory/item-types';
import { getHashtagsFromString } from 'app/inventory/note-hashtags';
import { DimStore } from 'app/inventory/store-types';
import {
  findItemForLoadout,
  getLight,
  getModsFromLoadout,
  isFashionPlug,
} from 'app/loadout-drawer/loadout-utils';
import { UNSET_PLUG_HASH } from 'app/loadout/known-values';
import { Loadout, LoadoutItem } from 'app/loadout/loadout-types';
import { DEFAULT_ORNAMENTS, DEFAULT_SHADER } from 'app/search/d2-known-values';
import { powerLevelByKeyword } from 'app/search/power-levels';
import { matchText, plainString, testStringsFromDisplayProperties } from 'app/search/text-utils';
import { compact, filterMap } from 'app/utils/collections';
import { emptyArray } from 'app/utils/empty';
import { isClassCompatible, itemCanBeEquippedByStoreId } from 'app/utils/item-utils';
import { plugFitsIntoSocket } from 'app/utils/socket-utils';
import { DamageType, DestinyInventoryItemDefinition } from 'bungie-api-ts/destiny2';
import { BucketHashes } from 'data/d2/generated-enums';
import { memoize } from 'es-toolkit';
import { FilterDefinition } from '../../filter-types';
import { quoteFilterString } from '../../query-parser';
import { LoadoutFilterContext, LoadoutSuggestionsContext } from '../loadout-filter-types';

function deduplicate<T>(someArray: (T | undefined | null)[]) {
  return compact(Array.from(new Set(someArray)));
}

function subclassFromLoadout(
  loadout: Loadout,
  d2Definitions: D2ManifestDefinitions,
  allItems: DimItem[] | undefined,
  store: DimStore | undefined,
) {
  for (const item of loadout.items) {
    const resolvedItem = findItemForLoadout(
      d2Definitions,
      allItems ?? emptyArray(),
      store?.id,
      item,
    );
    if (resolvedItem?.bucket.hash === BucketHashes.Subclass) {
      return resolvedItem;
    }
  }
}

function isLoadoutCompatibleWithStore(loadout: Loadout, store: DimStore | undefined) {
  return !store || isClassCompatible(loadout.classType, store.classType);
}

function isDefaultFashionPlug(hash: number): boolean {
  return hash === DEFAULT_SHADER || DEFAULT_ORNAMENTS.includes(hash);
}

function testPlugDefName(
  test: (str: string) => boolean,
  plugDef: DestinyInventoryItemDefinition | undefined,
  defs: D2ManifestDefinitions,
  includeTooltips = true,
): boolean {
  if (!plugDef) {
    return false;
  }
  if (testStringsFromDisplayProperties(test, plugDef.displayProperties, false)) {
    return true;
  }
  if (
    plugDef.perks?.some((perk) => {
      const perkDef = defs.SandboxPerk.getOptional(perk.perkHash);
      return Boolean(
        perkDef && testStringsFromDisplayProperties(test, perkDef.displayProperties, false),
      );
    })
  ) {
    return true;
  }
  return Boolean(
    includeTooltips && plugDef.tooltipNotifications?.some((t) => test(t.displayString)),
  );
}

function getEffectiveSocketOverrides(
  d2Definitions: D2ManifestDefinitions,
  loadoutItem: LoadoutItem,
  resolvedItem: DimItem,
  modsByBucket: { [bucketHash: number]: number[] | undefined } | undefined,
): Record<number, number> | undefined {
  let overrides: Record<number, number> | undefined = loadoutItem.socketOverrides;
  if (loadoutItem.equip && modsByBucket && resolvedItem.sockets) {
    for (const modHash of modsByBucket[resolvedItem.bucket.hash] ?? []) {
      if (modHash === UNSET_PLUG_HASH) {
        continue;
      }
      const modDef = d2Definitions.InventoryItem.getOptional(modHash);
      const socket =
        resolvedItem.sockets.allSockets.find((s) => plugFitsIntoSocket(s, modHash)) ??
        (isFashionPlug(modDef) && modDef?.plug?.plugCategoryHash
          ? resolvedItem.sockets.allSockets.find(
              (s) => s.plugged?.plugDef.plug.plugCategoryHash === modDef.plug?.plugCategoryHash,
            )
          : undefined);
      if (socket) {
        overrides = { ...overrides, [socket.socketIndex]: modHash };
      }
    }
  }
  return overrides;
}

function testItemPerkNames(
  test: (str: string) => boolean,
  d2Definitions: D2ManifestDefinitions,
  loadoutItem: LoadoutItem,
  resolvedItem: DimItem,
  modsByBucket: { [bucketHash: number]: number[] | undefined } | undefined,
): boolean {
  if (resolvedItem.sockets) {
    const overrides = getEffectiveSocketOverrides(
      d2Definitions,
      loadoutItem,
      resolvedItem,
      modsByBucket,
    );
    for (const socket of resolvedItem.sockets.allSockets) {
      const overrideHash = overrides?.[socket.socketIndex];
      if (overrideHash && overrideHash !== UNSET_PLUG_HASH) {
        if (
          testPlugDefName(
            test,
            d2Definitions.InventoryItem.getOptional(overrideHash),
            d2Definitions,
            true,
          )
        ) {
          return true;
        }
        continue;
      }
      for (const plug of socket.plugOptions) {
        if (testPlugDefName(test, plug.plugDef, d2Definitions, false)) {
          return true;
        }
      }
      if (socket.plugged?.plugDef.tooltipNotifications?.some((t) => test(t.displayString))) {
        return true;
      }
    }
  }
  if (resolvedItem.setBonus) {
    if (testStringsFromDisplayProperties(test, resolvedItem.setBonus.displayProperties, false)) {
      return true;
    }
    for (const bonus of resolvedItem.setBonus.setPerks) {
      const perkDef = d2Definitions.SandboxPerk.getOptional(bonus.sandboxPerkHash);
      if (perkDef && testStringsFromDisplayProperties(test, perkDef.displayProperties, false)) {
        return true;
      }
    }
  }
  return false;
}

type EquippedItemBuckets = Record<string, DimItem[]>;

/**  Convenience check for items that contribute to power level */
function equipsAllItemsForPowerLevel(items: EquippedItemBuckets): boolean {
  return (
    (items[BucketHashes.KineticWeapons]?.length > 0 &&
      items[BucketHashes.EnergyWeapons]?.length > 0 &&
      items[BucketHashes.PowerWeapons]?.length > 0 &&
      items[BucketHashes.Helmet]?.length > 0 &&
      items[BucketHashes.Gauntlets]?.length > 0 &&
      items[BucketHashes.ChestArmor]?.length > 0 &&
      items[BucketHashes.LegArmor]?.length > 0 &&
      items[BucketHashes.ClassArmor]?.length > 0) ??
    false
  );
}

/** Convenience function to get all items that contribute to power level */
function allLoadoutItemsForPowerLevel(items: EquippedItemBuckets): DimItem[] {
  return [
    items[BucketHashes.KineticWeapons],
    items[BucketHashes.EnergyWeapons],
    items[BucketHashes.PowerWeapons],
    items[BucketHashes.Helmet],
    items[BucketHashes.Gauntlets],
    items[BucketHashes.ChestArmor],
    items[BucketHashes.LegArmor],
    items[BucketHashes.ClassArmor],
  ].flat();
}

/**
 * Simplified version of getItemsFromLoadoutItems that doesn't generate warnItems, and only
 * converts equipped armor and weapons that can be equipped.
 */
function getEquippedItemsFromLoadout(
  loadout: Loadout,
  d2Definitions: D2ManifestDefinitions,
  allItems: DimItem[],
  store: DimStore,
): EquippedItemBuckets {
  // We have two big requirements here:
  // 1. items must be weapons or armor
  // 2. items must be able to be equipped by the character
  // This may not be sufficient, but for the moment it seems good enough
  const dimItems = filterMap(loadout.items, (loadoutItem) => {
    if (loadoutItem.equip) {
      const newItem = findItemForLoadout(d2Definitions, allItems, store.id, loadoutItem);
      if (
        newItem &&
        (newItem.bucket.inWeapons || newItem.bucket.inArmor) &&
        itemCanBeEquippedByStoreId(newItem, store.id, loadout.classType, true)
      ) {
        return newItem;
      }
    }
  });
  // Resolve this into an object that tells us what we need to know
  return Object.groupBy(dimItems, (item) => item.bucket.hash);
}

const freeformFilters: FilterDefinition<
  Loadout,
  LoadoutFilterContext,
  LoadoutSuggestionsContext
>[] = [
  {
    keywords: ['name', 'exactname'],
    description: tl('LoadoutFilter.Name'),
    format: 'freeform',
    suggestionsGenerator: ({ loadouts, selectedLoadoutsStore }) =>
      loadouts
        ?.filter((loadout) => isLoadoutCompatibleWithStore(loadout, selectedLoadoutsStore))
        .map((loadout) => `exactname:${quoteFilterString(loadout.name.toLowerCase())}`),
    filter: ({ filterValue, language, lhs }) => {
      const test = matchText(filterValue, language, /* exact */ lhs === 'exactname');
      return (loadout) => test(loadout.name);
    },
  },
  {
    keywords: ['subclass'],
    description: tl('LoadoutFilter.Subclass'),
    format: 'freeform',
    suggestionsGenerator: ({ loadouts, allItems, d2Definitions, selectedLoadoutsStore }) => {
      if (!loadouts || !d2Definitions) {
        return [];
      }

      return deduplicate(
        loadouts.flatMap((loadout) => {
          if (!isLoadoutCompatibleWithStore(loadout, selectedLoadoutsStore)) {
            return;
          }
          const subclass = subclassFromLoadout(
            loadout,
            d2Definitions,
            allItems,
            selectedLoadoutsStore,
          );
          if (!subclass) {
            return;
          }
          const damageName = subclass.element?.displayProperties.name;
          return [
            `subclass:${quoteFilterString(subclass.name.toLowerCase())}`,
            damageName && `subclass:${quoteFilterString(damageName.toLowerCase())}`,
            // Prismatic subclasses use the Kinetic damage type.
            subclass.element?.enumValue === DamageType.Kinetic
              ? `subclass:${quoteFilterString(t('Glyphs.Prismatic').toLowerCase())}`
              : undefined,
          ];
        }),
      );
    },
    filter: ({ filterValue, language, allItems, d2Definitions, selectedLoadoutsStore }) => {
      const test = matchText(filterValue, language, false);
      return (loadout: Loadout) => {
        if (!isLoadoutCompatibleWithStore(loadout, selectedLoadoutsStore)) {
          return false;
        }

        const subclass =
          d2Definitions &&
          subclassFromLoadout(loadout, d2Definitions, allItems, selectedLoadoutsStore);
        if (!subclass) {
          return false;
        }
        if (test(subclass.name)) {
          return true;
        }

        const damageName = subclass.element?.displayProperties.name;
        return (
          (damageName !== undefined && test(damageName)) ||
          (subclass.element?.enumValue === DamageType.Kinetic && test(t('Glyphs.Prismatic')))
        );
      };
    },
  },
  {
    keywords: ['contains', 'exactcontains'],
    description: tl('LoadoutFilter.Contains'),
    format: 'freeform',
    suggestionsGenerator: ({ d2Definitions, allItems, loadouts, selectedLoadoutsStore }) => {
      if (!d2Definitions || !loadouts) {
        return [];
      }

      return deduplicate(
        loadouts.flatMap((loadout) => {
          if (!isLoadoutCompatibleWithStore(loadout, selectedLoadoutsStore)) {
            return;
          }

          const itemSuggestions = loadout.items.map((item) => {
            const resolvedItem = findItemForLoadout(
              d2Definitions,
              allItems ?? emptyArray(),
              selectedLoadoutsStore?.id,
              item,
            );
            return (
              resolvedItem && `exactcontains:${quoteFilterString(resolvedItem.name.toLowerCase())}`
            );
          });
          const modSuggestions = getModsFromLoadout(d2Definitions, loadout).map(
            (mod) =>
              `exactcontains:${quoteFilterString(mod.resolvedMod.displayProperties.name.toLowerCase())}`,
          );

          return [...itemSuggestions, ...modSuggestions];
        }),
      );
    },
    filter: ({ filterValue, language, allItems, d2Definitions, selectedLoadoutsStore, lhs }) => {
      const test = matchText(filterValue, language, lhs === 'exactcontains');
      return (loadout) => {
        if (!d2Definitions || !isLoadoutCompatibleWithStore(loadout, selectedLoadoutsStore)) {
          return false;
        }

        return (
          loadout.items.some((item) => {
            const resolvedItem = findItemForLoadout(
              d2Definitions,
              allItems,
              selectedLoadoutsStore?.id,
              item,
            );
            return resolvedItem && test(resolvedItem?.name);
          }) ||
          getModsFromLoadout(d2Definitions, loadout).some((mod) =>
            test(mod.resolvedMod.displayProperties.name),
          )
        );
      };
    },
  },
  {
    keywords: ['perkname', 'exactperk'],
    description: tl('LoadoutFilter.PerkName'),
    format: 'freeform',
    suggestionsGenerator: ({ d2Definitions, allItems, loadouts, selectedLoadoutsStore }) => {
      if (!d2Definitions || !loadouts) {
        return [];
      }

      const perkNames = new Set<string>();
      const addName = (name: string | undefined) => {
        if (name) {
          perkNames.add(name.toLowerCase());
        }
      };

      for (const loadout of loadouts) {
        if (!isLoadoutCompatibleWithStore(loadout, selectedLoadoutsStore)) {
          continue;
        }

        for (const mod of getModsFromLoadout(d2Definitions, loadout)) {
          addName(mod.resolvedMod.displayProperties.name);
        }

        for (const modHashes of Object.values(loadout.parameters?.modsByBucket ?? {})) {
          for (const modHash of modHashes ?? []) {
            if (modHash !== UNSET_PLUG_HASH && !isDefaultFashionPlug(modHash)) {
              addName(d2Definitions.InventoryItem.getOptional(modHash)?.displayProperties.name);
            }
          }
        }

        for (const loadoutItem of loadout.items) {
          const resolvedItem = findItemForLoadout(
            d2Definitions,
            allItems ?? emptyArray(),
            selectedLoadoutsStore?.id,
            loadoutItem,
          );
          if (resolvedItem) {
            const overrides = getEffectiveSocketOverrides(
              d2Definitions,
              loadoutItem,
              resolvedItem,
              loadout.parameters?.modsByBucket,
            );
            for (const socket of resolvedItem.sockets?.allSockets ?? []) {
              const overrideHash = overrides?.[socket.socketIndex];
              if (overrideHash && overrideHash !== UNSET_PLUG_HASH) {
                if (!isDefaultFashionPlug(overrideHash)) {
                  addName(
                    d2Definitions.InventoryItem.getOptional(overrideHash)?.displayProperties.name,
                  );
                }
              } else if (socket.isPerk) {
                for (const plug of socket.plugOptions) {
                  addName(plug.plugDef.displayProperties.name);
                }
              } else if (
                socket.plugged &&
                isFashionPlug(socket.plugged.plugDef) &&
                !isDefaultFashionPlug(socket.plugged.plugDef.hash)
              ) {
                addName(socket.plugged.plugDef.displayProperties.name);
              }
            }
            if (resolvedItem.setBonus) {
              addName(resolvedItem.setBonus.displayProperties.name);
              for (const perk of resolvedItem.setBonus.setPerks) {
                addName(
                  d2Definitions.SandboxPerk.getOptional(perk.sandboxPerkHash)?.displayProperties
                    .name,
                );
              }
            }
          } else if (loadoutItem.socketOverrides) {
            for (const overrideHash of Object.values(loadoutItem.socketOverrides)) {
              if (overrideHash !== UNSET_PLUG_HASH && !isDefaultFashionPlug(overrideHash)) {
                addName(
                  d2Definitions.InventoryItem.getOptional(overrideHash)?.displayProperties.name,
                );
              }
            }
          }
        }
      }

      return Array.from(perkNames, (name) => `exactperk:${quoteFilterString(name)}`);
    },
    filter: ({ filterValue, language, allItems, d2Definitions, selectedLoadoutsStore, lhs }) => {
      const test = memoize(matchText(filterValue, language, /* exact */ lhs === 'exactperk'));
      return (loadout) => {
        if (!d2Definitions || !isLoadoutCompatibleWithStore(loadout, selectedLoadoutsStore)) {
          return false;
        }

        if (
          getModsFromLoadout(d2Definitions, loadout).some((mod) =>
            testPlugDefName(test, mod.resolvedMod, d2Definitions),
          )
        ) {
          return true;
        }

        if (
          Object.values(loadout.parameters?.modsByBucket ?? {}).some((modHashes) =>
            modHashes?.some(
              (modHash) =>
                modHash !== UNSET_PLUG_HASH &&
                testPlugDefName(
                  test,
                  d2Definitions.InventoryItem.getOptional(modHash),
                  d2Definitions,
                ),
            ),
          )
        ) {
          return true;
        }

        return loadout.items.some((loadoutItem) => {
          const resolvedItem = findItemForLoadout(
            d2Definitions,
            allItems,
            selectedLoadoutsStore?.id,
            loadoutItem,
          );
          if (resolvedItem) {
            return testItemPerkNames(
              test,
              d2Definitions,
              loadoutItem,
              resolvedItem,
              loadout.parameters?.modsByBucket,
            );
          }
          return Boolean(
            loadoutItem.socketOverrides &&
            Object.values(loadoutItem.socketOverrides).some(
              (hash) =>
                hash !== UNSET_PLUG_HASH &&
                testPlugDefName(test, d2Definitions.InventoryItem.getOptional(hash), d2Definitions),
            ),
          );
        });
      };
    },
  },
  {
    keywords: 'notes',
    description: tl('LoadoutFilter.Notes'),
    format: 'freeform',
    filter: ({ filterValue, language }) => {
      filterValue = plainString(filterValue, language);
      return (loadout) =>
        Boolean(loadout.notes && plainString(loadout.notes, language).includes(filterValue));
    },
  },
  {
    keywords: 'keyword',
    description: tl('LoadoutFilter.PartialMatch'),
    format: 'freeform',
    suggestionsGenerator: ({ loadouts, selectedLoadoutsStore }) =>
      loadouts
        ? Array.from(
            new Set([
              ...loadouts
                .filter((loadout) => isLoadoutCompatibleWithStore(loadout, selectedLoadoutsStore))
                .flatMap((loadout) => getHashtagsFromString(loadout.notes, loadout.notes)),
            ]),
          )
        : [],
    filter: ({ filterValue, language }) => {
      filterValue = plainString(filterValue, language);
      const test = (s: string) => plainString(s, language).includes(filterValue);
      return (loadout) => test(loadout.name) || Boolean(loadout.notes && test(loadout.notes));
    },
  },
  {
    keywords: ['light', 'power'],
    /* t('Filter.PowerKeywords') */
    description: tl('LoadoutFilter.LoadoutLight'),
    format: 'range',
    overload: powerLevelByKeyword,
    filter: ({ compare, allItems, d2Definitions, selectedLoadoutsStore }) => {
      if (!d2Definitions || !selectedLoadoutsStore || !allItems) {
        return () => false;
      }
      return (loadout: Loadout) => {
        if (!isLoadoutCompatibleWithStore(loadout, selectedLoadoutsStore)) {
          return false;
        }

        // Get the equipped items that contribute to the power level (weapons, armor)
        const equippedItems = getEquippedItemsFromLoadout(
          loadout,
          d2Definitions,
          allItems,
          selectedLoadoutsStore,
        );

        // Require that the loadout has an item in all weapon + armor slots
        if (!equipsAllItemsForPowerLevel(equippedItems)) {
          return false;
        }

        // Calculate light level of items
        const lightLevel = Math.floor(
          getLight(selectedLoadoutsStore, allLoadoutItemsForPowerLevel(equippedItems)),
        );
        return Boolean(compare!(lightLevel));
      };
    },
  },
];

export default freeformFilters;
