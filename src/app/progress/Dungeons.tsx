import { DimStore } from 'app/inventory/store-types';
import { DestinyProfileResponse } from 'bungie-api-ts/destiny2';
import Dungeon from './Dungeon';
import { getCurrentDungeonActivityHashes } from './dungeon-info';
import PursuitGrid from './PursuitGrid';

/**
 * Displays the currently featured dungeons.
 */
export default function Dungeons({
  store,
  profileInfo,
}: {
  store: DimStore;
  profileInfo: DestinyProfileResponse;
}) {
  const currentDungeonHashes = getCurrentDungeonActivityHashes(profileInfo);

  return (
    <PursuitGrid>
      {currentDungeonHashes.map((activityHash) => (
        <Dungeon
          key={activityHash}
          activityHash={activityHash}
          store={store}
          profileInfo={profileInfo}
        />
      ))}
    </PursuitGrid>
  );
}
