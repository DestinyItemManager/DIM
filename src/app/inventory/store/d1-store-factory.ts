import {
  D1CharacterData,
  D1Inventory,
  D1ItemComponent,
  D1StoresData,
  D1VaultInventory,
} from 'app/destiny1/d1-manifest-types';
import { t } from 'app/i18next-t';
import { infoLog } from 'app/utils/log';
import { HashLookup } from 'app/utils/util-types';
import { DestinyClass, DestinyDisplayPropertiesDefinition } from 'bungie-api-ts/destiny2';
import vaultBackground from 'images/vault-background.svg';
import vaultIcon from 'images/vault.svg';
import { D1ManifestDefinitions } from '../../destiny1/d1-definitions';
import { InventoryBuckets } from '../inventory-buckets';
import { D1Store, DimStore } from '../store-types';
import { getCharacterStatsData } from './character-utils';
import { processItems } from './d1-item-factory';

// Label isn't used, but it helps us understand what each one is
const progressionMeta: HashLookup<{ label: string; order: number }> = {
  529303302: { label: 'Cryptarch', order: 0 },
  3233510749: { label: 'Vanguard', order: 1 },
  1357277120: { label: 'Crucible', order: 2 },
  2778795080: { label: 'Dead Orbit', order: 3 },
  1424722124: { label: 'Future War Cult', order: 4 },
  3871980777: { label: 'New Monarchy', order: 5 },
  2161005788: { label: 'Iron Banner', order: 6 },
  174528503: { label: "Crota's Bane", order: 7 },
  807090922: { label: "Queen's Wrath", order: 8 },
  3641985238: { label: 'House of Judgment', order: 9 },
  2335631936: { label: 'Gunsmith', order: 10 },
  2576753410: { label: 'SRL', order: 11 },
};

function makeCharacter(
  characterComponent: D1CharacterData,
  defs: D1ManifestDefinitions,
  mostRecentLastPlayed: Date,
) {
  const character = characterComponent.character;
  const race = defs.Race.get(character.characterBase.raceHash);
  const klass = defs.Class.get(character.characterBase.classHash);
  let genderRace: string;
  let className: string;
  let raceName: string;
  let gender: DimStore['gender'];
  let genderName: DimStore['genderName'];
  if (character.characterBase.genderType === 0) {
    gender = 'male';
    genderName = 'male';
    genderRace = race.raceNameMale;
    raceName = race.raceNameMale;
    className = klass.classNameMale;
  } else {
    gender = 'female';
    genderName = 'female';
    genderRace = race.raceNameFemale;
    raceName = race.raceNameFemale;
    className = klass.classNameFemale;
  }

  const lastPlayed = new Date(character.characterBase.dateLastPlayed);

  const progressions = characterComponent.progression?.progressions ?? [];
  for (const prog of progressions) {
    Object.assign(
      prog,
      defs.Progression.get(prog.progressionHash),
      progressionMeta[prog.progressionHash],
    );
    const faction = Object.values(defs.Faction.getAll()).find(
      (f) => f.progressionHash === prog.progressionHash,
    );
    if (faction) {
      prog.faction = faction;
    }
  }

  const store: D1Store = {
    destinyVersion: 1,
    id: characterComponent.id,
    name: t('ItemService.StoreName', {
      genderRace,
      className,
    }),
    icon: `https://www.bungie.net/${character.emblemPath}`,
    current: mostRecentLastPlayed.getTime() === lastPlayed.getTime(),
    lastPlayed,
    background: `https://www.bungie.net/${character.backgroundPath}`,
    level: character.characterLevel,
    powerLevel: character.characterBase.powerLevel,
    stats: getCharacterStatsData(defs, character.characterBase),
    classType: character.characterBase.classType,
    className,
    gender,
    race: raceName,
    genderRace,
    genderName,
    percentToNextLevel: character.percentToNextLevel / 100,
    progressions,
    advisors: characterComponent.advisors!,
    isVault: false,
    items: [],
    hadErrors: false,
  };

  return store;
}

function makeVault() {
  const store: D1Store = {
    destinyVersion: 1,
    id: 'vault',
    name: t('Bucket.Vault'),
    classType: DestinyClass.Unknown,
    current: false,
    genderName: '',
    className: t('Bucket.Vault'),
    lastPlayed: new Date('2005-01-01T12:00:01Z'),
    icon: vaultIcon,
    background: vaultBackground,
    items: [],
    isVault: true,
    progressions: [],
    advisors: {
      activities: {},
      activityCategories: {},
      bounties: {},
      quests: {},
      progressions: {},
      recordBooks: {},
    },
    level: 0,
    percentToNextLevel: 0,
    powerLevel: 0,
    gender: '',
    race: '',
    genderRace: '',
    stats: [],
    hadErrors: false,
  };
  return store;
}

/**
 * Build DIM stores, with all their items, and the account's currencies from the raw D1 API
 * responses.
 */
export function buildD1Stores(
  defs: D1ManifestDefinitions,
  buckets: InventoryBuckets,
  { characters, profileInventory, vaultInventory }: D1StoresData,
) {
  const lastPlayedDate = findLastPlayedDate(characters);
  const stores = [
    ...characters.map((characterData) =>
      processCharacter(characterData, defs, buckets, lastPlayedDate),
    ),
    processVault(vaultInventory, defs, buckets),
  ];
  const currencies = processCurrencies(profileInventory, defs);
  return { stores, currencies };
}

function processCurrencies(profileInventory: D1Inventory, defs: D1ManifestDefinitions) {
  try {
    return profileInventory.currencies.map((c) => {
      const itemDef = defs.InventoryItem.get(c.itemHash);
      return {
        itemHash: c.itemHash,
        quantity: c.value,
        displayProperties: {
          name: itemDef.itemName,
          description: itemDef.itemDescription,
          icon: itemDef.icon,
          hasIcon: Boolean(itemDef.icon),
        } as DestinyDisplayPropertiesDefinition,
      };
    });
  } catch (e) {
    infoLog('d1-stores', 'error processing currencies', e);
  }
  return [];
}

/**
 * Process a single store from its raw form to a DIM store, with all the items.
 */
function processCharacter(
  characterData: D1CharacterData,
  defs: D1ManifestDefinitions,
  buckets: InventoryBuckets,
  lastPlayedDate: Date,
) {
  const store = makeCharacter(characterData, defs, lastPlayedDate);

  let items: D1ItemComponent[] = [];
  for (const buckets of Object.values(characterData.inventory.buckets)) {
    for (const bucket of buckets) {
      for (const item of bucket.items) {
        item.bucket = bucket.bucketHash;
      }
      items = items.concat(bucket.items);
    }
  }

  store.items = processItems(store, items, defs, buckets);
  store.hadErrors = items.length !== store.items.length;
  return store;
}

/**
 * Process a single store from its raw form to a DIM store, with all the items.
 */
function processVault(
  vaultInventory: D1VaultInventory,
  defs: D1ManifestDefinitions,
  buckets: InventoryBuckets,
) {
  const store = makeVault();

  let items: D1ItemComponent[] = [];

  for (const bucket of Object.values(vaultInventory.buckets)) {
    for (const item of bucket.items) {
      item.bucket = bucket.bucketHash;
    }
    items = items.concat(bucket.items);
  }

  store.items = processItems(store, items, defs, buckets);
  store.hadErrors = items.length !== store.items.length;
  return store;
}

/**
 * Find the date of the most recently played character.
 */
function findLastPlayedDate(characterData: D1CharacterData[]): Date {
  return characterData.reduce((memo, characterData) => {
    const d1 = new Date(characterData.character.characterBase.dateLastPlayed);

    return memo ? (d1 >= memo ? d1 : memo) : d1;
  }, new Date(0));
}
