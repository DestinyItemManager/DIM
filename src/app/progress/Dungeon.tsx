import { useD2Definitions } from 'app/manifest/selectors';
import { buildDungeonDetails, DungeonCharacter } from './dungeon-info';
import { DungeonActivity, DungeonDisplay } from './DungeonDisplay';

/**
 * Displays one featured dungeon.
 */
export default function Dungeon({
  activityHash,
  characters,
  selectedCharacterId,
}: {
  activityHash: number;
  characters: readonly DungeonCharacter[];
  selectedCharacterId: string;
}) {
  const defs = useD2Definitions()!;

  const dungeon = buildDungeonDetails(activityHash, characters, selectedCharacterId, defs);

  if (!dungeon) {
    return null;
  }

  return (
    <DungeonDisplay displayProperties={dungeon.displayProperties} characters={dungeon.progress}>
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
