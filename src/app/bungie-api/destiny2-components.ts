import { DestinyComponentType } from 'bungie-api-ts/destiny2';

// These are in their own module, with no other app imports, so that
// build/update-test-data.ts can request the same components the app does.

/** The profile components DIM loads for the user's stores. */
export const storesComponents = [
  DestinyComponentType.Profiles,
  DestinyComponentType.ProfileInventories,
  DestinyComponentType.ProfileCurrencies,
  DestinyComponentType.Characters,
  DestinyComponentType.CharacterInventories,
  DestinyComponentType.CharacterProgressions,
  DestinyComponentType.CharacterActivities,
  DestinyComponentType.CharacterEquipment,
  // TODO: consider loading less item data, and then loading item details on click? Makes searches hard though.
  DestinyComponentType.ItemInstances,
  DestinyComponentType.ItemObjectives,
  DestinyComponentType.ItemSockets,
  DestinyComponentType.ItemCommonData,
  DestinyComponentType.Collectibles,
  DestinyComponentType.ItemPlugStates,
  DestinyComponentType.ItemReusablePlugs,
  // TODO: We should try to defer this until the popup is open!
  DestinyComponentType.ItemPlugObjectives,
  // TODO: we should defer this unless you're on the collections screen
  DestinyComponentType.Records,
  DestinyComponentType.Metrics,
  DestinyComponentType.StringVariables,
  DestinyComponentType.ProfileProgression,
  DestinyComponentType.Transitory,
  DestinyComponentType.CharacterLoadouts,
  DestinyComponentType.PresentationNodes,

  // This is a lot of data and currently not used.
  // DestinyComponentType.Craftables,
];

/** The components DIM loads for all of a character's vendors. */
export const vendorsComponents = [
  DestinyComponentType.Vendors,
  DestinyComponentType.VendorSales,
  DestinyComponentType.ItemCommonData,
  DestinyComponentType.CurrencyLookups,
];
