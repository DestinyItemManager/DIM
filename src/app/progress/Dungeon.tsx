import { DimStore } from 'app/inventory/store-types';
import { useD2Definitions } from 'app/manifest/selectors';
import { emptyArray } from 'app/utils/empty';
import { DestinyProfileResponse } from 'bungie-api-ts/destiny2';
import { buildDungeonDetails } from './dungeon-info';
import { DungeonActivity, DungeonDisplay } from './DungeonDisplay';
import { getCharacterActivities } from './selectors';

/**
 * Displays one featured dungeon.
 */
export default function Dungeon({
  activityHash,
  store,
  profileInfo,
}: {
  activityHash: number;
  store: DimStore;
  profileInfo: DestinyProfileResponse;
}) {
  const defs = useD2Definitions()!;

  const activities =
    getCharacterActivities(profileInfo, store.id)?.availableActivities ?? emptyArray();

  const dungeon = buildDungeonDetails(activityHash, activities, defs);

  if (!dungeon) {
    return null;
  }

  return (
    <DungeonDisplay displayProperties={dungeon.displayProperties} complete={dungeon.complete}>
      {dungeon.variants.map((variant) => (
        <DungeonActivity
          key={variant.activityHash}
          displayName={variant.name}
          modifierHashes={variant.modifierHashes}
        />
      ))}
    </DungeonDisplay>
  );
}
