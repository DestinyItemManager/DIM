import { DestinyProfileResponse } from 'bungie-api-ts/destiny2';
import Dungeon from './Dungeon';
import { DungeonCharacter, getCurrentDungeonActivityHashes } from './dungeon-info';
import PursuitGrid from './PursuitGrid';

/**
 * Displays the currently featured dungeons.
 */
export default function Dungeons({
  characters,
  selectedCharacterId,
  profileInfo,
}: {
  characters: readonly DungeonCharacter[];
  selectedCharacterId: string;
  profileInfo: DestinyProfileResponse;
}) {
  const currentDungeonHashes = getCurrentDungeonActivityHashes(profileInfo);

  return (
    <PursuitGrid>
      {currentDungeonHashes.map((activityHash) => (
        <Dungeon
          key={activityHash}
          activityHash={activityHash}
          characters={characters}
          selectedCharacterId={selectedCharacterId}
        />
      ))}
    </PursuitGrid>
  );
}
