import { D2ManifestDefinitions } from 'app/destiny2/d2-definitions';
import { DimStore } from 'app/inventory/store-types';
import { DUNGEON_ACTIVITY_TYPE_HASH } from 'app/search/d2-known-values';
import { emptyArray } from 'app/utils/empty';
import {
  DestinyActivity,
  DestinyActivityDefinition,
  DestinyDisplayPropertiesDefinition,
  DestinyProfileResponse,
} from 'bungie-api-ts/destiny2';
import { getCharacterActivities } from './selectors';

const MILLISECONDS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;

/**
 * Standard/Normal activity hashes, in weekly rotation order.
 *
 * The live Weekly Dungeon Challenge is authoritative. This is only used when live challenges across
 * all characters do not identify both rotating dungeons.
 */
const ROTATING_DUNGEON_ACTIVITY_HASHES = [
  2032534090, // Shattered Throne
  2582501063, // Pit of Heresy
  1077850348, // Prophecy
  4078656646, // Grasp of Avarice
  2823159265, // Duality
  1262462921, // Spire of the Watcher
  313828469, // Ghosts of the Deep
  2004855007, // Warlord's Ruin
  300092127, // Vesper's Host
  3834447244, // Sundered Doctrine
] as const;

/**
 * Equilibrium is currently featured every week outside the two-dungeon rotation.
 */
const EQUILIBRIUM_ACTIVITY_HASH = 2727361621;

/**
 * Use reset of 2026-11-24 17:00 UTC as anchor date:
 * Duality + Vesper's Host.
 */
const ROTATION_ANCHOR = Date.parse('2026-11-24T17:00:00Z');
/**
 * Featured dungeons are just fixed offsets of rotation array.
 */
const ROTATION_ANCHOR_INDICES = [4, 8] as const;

const rotatingDungeonActivityHashes = new Set<number>(ROTATING_DUNGEON_ACTIVITY_HASHES);

function isRotatingDungeonActivityHash(activityHash: number): boolean {
  return rotatingDungeonActivityHashes.has(activityHash);
}

interface DungeonVariant {
  activityHash: number;
  name?: string;
  modifierHashes: number[];
}

export interface DungeonCharacter {
  id: string;
  label: string;
  activities: readonly DestinyActivity[];
}

export interface DungeonCharacterProgress {
  id: string;
  label: string;
  complete: boolean | undefined;
}

interface DungeonDetails {
  displayProperties: DestinyDisplayPropertiesDefinition;
  progress: DungeonCharacterProgress[];
  variants: DungeonVariant[];
}

/** Match the picker order, numbering characters only when they share a class. */
export function getDungeonCharacters(
  characters: readonly Pick<DimStore, 'id' | 'classType' | 'className'>[],
  profileInfo: DestinyProfileResponse,
): DungeonCharacter[] {
  return characters.map((character) => {
    const sameClass = characters.filter((other) => other.classType === character.classType);
    return {
      id: character.id,
      label:
        sameClass.length === 1
          ? character.className
          : `${character.className} ${sameClass.indexOf(character) + 1}`,
      activities:
        getCharacterActivities(profileInfo, character.id)?.availableActivities ?? emptyArray(),
    };
  });
}

function getDungeonName(activityDef: DestinyActivityDefinition): string {
  return activityDef.originalDisplayProperties?.name || activityDef.displayProperties.name;
}

function weeklyChallengeComplete(
  baseActivityHash: number,
  activities: readonly DestinyActivity[],
): boolean | undefined {
  const baseActivity = activities.find(
    (activity) =>
      activity.activityHash === baseActivityHash &&
      activity.isVisible &&
      (activity.canLead || activity.canJoin),
  );

  if (!baseActivity) {
    return undefined;
  }

  // Bungie removes completed weekly challenges. Only infer a clear if the activity is available.
  return (baseActivity.challenges ?? []).every(
    ({ objective }) => !objective.visible || objective.complete,
  );
}

/** Show weekly progress across characters, with modifiers for the selected character only. */
export function buildDungeonDetails(
  baseActivityHash: number,
  characters: readonly DungeonCharacter[],
  selectedCharacterId: string,
  defs: D2ManifestDefinitions,
): DungeonDetails | undefined {
  const baseActivityDef = defs.Activity.get(baseActivityHash);
  const dungeonMode = defs.ActivityMode.get(DUNGEON_ACTIVITY_TYPE_HASH);
  if (baseActivityDef?.activityTypeHash !== DUNGEON_ACTIVITY_TYPE_HASH || !dungeonMode) {
    return undefined;
  }

  const dungeonName = getDungeonName(baseActivityDef);
  const progress = characters.map(({ id, label, activities }) => ({
    id,
    label,
    complete: weeklyChallengeComplete(baseActivityHash, activities),
  }));
  if (!dungeonName || progress.every((character) => character.complete === undefined)) {
    return undefined;
  }

  const selectedIndex = progress.findIndex(
    (character) => character.id === selectedCharacterId && character.complete !== undefined,
  );
  const activities = characters[selectedIndex]?.activities ?? emptyArray();

  const variants = activities.flatMap((activity): DungeonVariant[] => {
    if (!activity.isVisible || (!activity.canLead && !activity.canJoin)) {
      return [];
    }

    const activityDef = defs.Activity.get(activity.activityHash);

    if (activityDef?.activityTypeHash !== DUNGEON_ACTIVITY_TYPE_HASH) {
      return [];
    }

    if (getDungeonName(activityDef) !== dungeonName) {
      return [];
    }

    const modifierHashes = (activity.modifierHashes ?? []).filter((modifierHash) =>
      Boolean(defs.ActivityModifier.get(modifierHash)?.displayProperties.name),
    );

    // Don't render an empty Standard/Normal/Master heading.
    if (modifierHashes.length === 0) {
      return [];
    }

    const selectionName = activityDef.selectionScreenDisplayProperties?.name;

    return [
      {
        activityHash: activity.activityHash,
        name: selectionName && selectionName !== dungeonName ? selectionName : undefined,
        modifierHashes,
      },
    ];
  });

  return {
    displayProperties: {
      ...dungeonMode.displayProperties,
      name: dungeonName,
    },
    progress,
    variants,
  };
}

function positiveModulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

/**
 * Calculate the expected two-dungeon rotation for the reset containing `at`.
 */
function getExpectedRotatingDungeonHashes(at = Date.now()): number[] {
  const weeksSinceAnchor = Math.floor((at - ROTATION_ANCHOR) / MILLISECONDS_PER_WEEK);

  return ROTATION_ANCHOR_INDICES.map(
    (anchorIndex) =>
      ROTATING_DUNGEON_ACTIVITY_HASHES[
        positiveModulo(anchorIndex + weeksSinceAnchor, ROTATING_DUNGEON_ACTIVITY_HASHES.length)
      ],
  );
}

/**
 * Determine the currently featured dungeons. Prefer live Bungie challenges when they identify the rotation.
 * Fill missing slots from the schedule only when the visible challenges agree with it.
 */
function resolveRotatingDungeonHashes(
  liveActivityHashes: Iterable<number>,
  at = Date.now(),
): number[] {
  const liveHashes = [...new Set([...liveActivityHashes].filter(isRotatingDungeonActivityHash))];

  if (liveHashes.length >= 2) {
    return liveHashes;
  }

  const expectedHashes = getExpectedRotatingDungeonHashes(at);
  return liveHashes.every((hash) => expectedHashes.includes(hash)) ? expectedHashes : liveHashes;
}

/**
 * Find rotating dungeons whose Weekly Dungeon Challenge is still present on
 * at least one character.
 */
function getLiveRotatingDungeonHashes(profileInfo: DestinyProfileResponse): number[] {
  const liveHashes = new Set<number>();

  for (const characterActivities of Object.values(profileInfo.characterActivities?.data ?? {})) {
    for (const activity of characterActivities.availableActivities ?? []) {
      if (
        isRotatingDungeonActivityHash(activity.activityHash) &&
        activity.challenges?.some((challenge) => challenge.objective.visible)
      ) {
        liveHashes.add(activity.activityHash);
      }
    }
  }

  return [...liveHashes];
}

/**
 * Determine the dungeons that should be displayed for the current week.
 */
export function getCurrentDungeonActivityHashes(
  profileInfo: DestinyProfileResponse,
  at = Date.now(),
): number[] {
  const liveRotatingDungeonHashes = getLiveRotatingDungeonHashes(profileInfo);

  const rotatingDungeonHashes = resolveRotatingDungeonHashes(liveRotatingDungeonHashes, at);

  return [...rotatingDungeonHashes, EQUILIBRIUM_ACTIVITY_HASH];
}
