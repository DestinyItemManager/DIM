import { D2ManifestDefinitions } from 'app/destiny2/d2-definitions';
import { DUNGEON_ACTIVITY_TYPE_HASH } from 'app/search/d2-known-values';
import {
  DestinyActivity,
  DestinyActivityDefinition,
  DestinyDisplayPropertiesDefinition,
  DestinyProfileResponse,
} from 'bungie-api-ts/destiny2';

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

interface DungeonDetails {
  displayProperties: DestinyDisplayPropertiesDefinition;
  complete: boolean;
  variants: DungeonVariant[];
}

function getDungeonName(activityDef: DestinyActivityDefinition): string {
  return activityDef.originalDisplayProperties?.name || activityDef.displayProperties.name;
}

export function buildDungeonDetails(
  baseActivityHash: number,
  activities: readonly DestinyActivity[],
  defs: D2ManifestDefinitions,
): DungeonDetails | undefined {
  const baseActivity = activities.find(
    (activity) =>
      activity.activityHash === baseActivityHash &&
      activity.isVisible &&
      (activity.canLead || activity.canJoin),
  );

  const baseActivityDef = defs.Activity.get(baseActivityHash);
  const dungeonMode = defs.ActivityMode.get(DUNGEON_ACTIVITY_TYPE_HASH);

  if (
    !baseActivity ||
    baseActivityDef?.activityTypeHash !== DUNGEON_ACTIVITY_TYPE_HASH ||
    !dungeonMode
  ) {
    return undefined;
  }

  const dungeonName = getDungeonName(baseActivityDef);

  if (!dungeonName) {
    return undefined;
  }

  const activeObjectives = (baseActivity.challenges ?? [])
    .map((challenge) => challenge.objective)
    .filter((objective) => objective.visible);

  // Bungie removes the weekly challenge after it is completed. Once we
  // confirm a dungeon is featured, a missing challenge indicates that
  // this character completed it.
  const complete =
    activeObjectives.length === 0 || activeObjectives.every((objective) => objective.complete);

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
    complete,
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
