import { D2ManifestDefinitions } from 'app/destiny2/d2-definitions';
import { DUNGEON_ACTIVITY_TYPE_HASH } from 'app/search/d2-known-values';
import {
  DestinyActivity,
  DestinyActivityDefinition,
  DestinyClass,
  DestinyDisplayPropertiesDefinition,
  DestinyProfileResponse,
} from 'bungie-api-ts/destiny2';
import {
  buildDungeonDetails,
  getCurrentDungeonActivityHashes,
  getDungeonCharacters,
} from './dungeon-info';

const SHATTERED_THRONE = 2032534090;
const GRASP_OF_AVARICE = 4078656646;
const DUALITY = 2823159265;
const DUALITY_MASTER = 3012587626;
const GHOSTS_OF_THE_DEEP = 313828469;
const WARLORDS_RUIN = 2004855007;
const VESPERS_HOST = 300092127;
const PROPHECY = 1077850348;
const EQUILIBRIUM = 2727361621;

function challengeActivity(activityHash: number): DestinyActivity {
  return {
    activityHash,
    challenges: [
      {
        objective: {
          visible: true,
        },
      },
    ],
  } as DestinyActivity;
}

function profileWithActivities(
  ...activitiesByCharacter: DestinyActivity[][]
): DestinyProfileResponse {
  return {
    characterActivities: {
      data: Object.fromEntries(
        activitiesByCharacter.map((activities, index) => [
          `character-${index}`,
          { availableActivities: activities },
        ]),
      ),
    },
  } as unknown as DestinyProfileResponse;
}

const dungeonDisplayProperties = {
  name: 'Dungeon',
  description: 'Stats for Dungeons.',
  icon: '/generic-dungeon-icon.png',
  hasIcon: true,
} as DestinyDisplayPropertiesDefinition;

function activityDefinition(hash: number, variant: string): DestinyActivityDefinition {
  return {
    hash,
    activityTypeHash: DUNGEON_ACTIVITY_TYPE_HASH,
    displayProperties: {
      name: `Duality: ${variant}`,
    },
    originalDisplayProperties: {
      name: 'Duality',
    },
    selectionScreenDisplayProperties: {
      name: variant,
    },
  } as DestinyActivityDefinition;
}

function selectedCharacterActivity(
  activityHash: number,
  {
    challenge = false,
    modifierHashes = [],
  }: {
    challenge?: boolean;
    modifierHashes?: number[];
  } = {},
): DestinyActivity {
  return {
    activityHash,
    isVisible: true,
    canLead: true,
    canJoin: true,
    modifierHashes,
    challenges: challenge
      ? [
          {
            objective: {
              complete: false,
              visible: true,
            },
          },
        ]
      : [],
  } as DestinyActivity;
}

describe('dungeon info', () => {
  it('uses live dungeon challenges with the known rotation as a fallback', () => {
    const reset = Date.parse('2026-11-24T17:00:00Z');

    expect(
      getCurrentDungeonActivityHashes(
        profileWithActivities(
          [challengeActivity(GRASP_OF_AVARICE)],
          [challengeActivity(WARLORDS_RUIN)],
        ),
        reset,
      ),
    ).toEqual([GRASP_OF_AVARICE, WARLORDS_RUIN, EQUILIBRIUM]);

    expect(getCurrentDungeonActivityHashes(profileWithActivities([]), reset)).toEqual([
      DUALITY,
      VESPERS_HOST,
      EQUILIBRIUM,
    ]);

    expect(
      getCurrentDungeonActivityHashes(profileWithActivities([challengeActivity(DUALITY)]), reset),
    ).toEqual([DUALITY, VESPERS_HOST, EQUILIBRIUM]);

    expect(
      getCurrentDungeonActivityHashes(profileWithActivities([challengeActivity(PROPHECY)]), reset),
    ).toEqual([PROPHECY, EQUILIBRIUM]);

    expect(
      getCurrentDungeonActivityHashes(
        profileWithActivities([]),
        Date.parse('2026-12-08T17:00:00Z'),
      ),
    ).toEqual([GHOSTS_OF_THE_DEEP, SHATTERED_THRONE, EQUILIBRIUM]);
  });

  it('tracks weekly challenges by character and only shows the selected character’s modifiers', () => {
    const activityDefinitions = new Map([
      [DUALITY, activityDefinition(DUALITY, 'Standard')],
      [DUALITY_MASTER, activityDefinition(DUALITY_MASTER, 'Master')],
    ]);

    const modifierDefinitions = new Map([
      [
        200,
        {
          displayProperties: {
            name: 'Master Modifier',
          },
        },
      ],
    ]);

    const defs = {
      Activity: {
        get: (hash: number) => activityDefinitions.get(hash),
      },
      ActivityModifier: {
        get: (hash: number) => modifierDefinitions.get(hash),
      },
      ActivityMode: {
        get: () => ({
          displayProperties: dungeonDisplayProperties,
        }),
      },
    } as unknown as D2ManifestDefinitions;

    const profile = profileWithActivities(
      [
        selectedCharacterActivity(DUALITY, {
          challenge: true,
          modifierHashes: [100],
        }),
        selectedCharacterActivity(DUALITY_MASTER, {
          challenge: true,
          modifierHashes: [100, 200],
        }),
      ],
      [selectedCharacterActivity(DUALITY)],
    );
    const characters = getDungeonCharacters(
      [
        { id: 'character-0', className: 'Hunter', classType: DestinyClass.Hunter },
        { id: 'character-1', className: 'Hunter', classType: DestinyClass.Hunter },
        { id: 'character-2', className: 'Titan', classType: DestinyClass.Titan },
      ],
      profile,
    );
    const first = buildDungeonDetails(DUALITY, characters, 'character-0', defs);
    expect(first?.progress).toEqual([
      { id: 'character-0', label: 'Hunter 1', complete: false },
      { id: 'character-1', label: 'Hunter 2', complete: true },
      { id: 'character-2', label: 'Titan', complete: undefined },
    ]);
    expect(first?.variants).toEqual([
      {
        activityHash: DUALITY_MASTER,
        name: 'Master',
        modifierHashes: [200],
      },
    ]);

    const second = buildDungeonDetails(DUALITY, characters, 'character-1', defs);
    expect(second?.progress).toEqual(first?.progress);
    expect(second?.variants).toEqual([]);
    const unavailable = buildDungeonDetails(DUALITY, characters, 'character-2', defs);
    expect(unavailable?.progress).toEqual(first?.progress);
    expect(unavailable?.variants).toEqual([]);

    const locked = {
      ...characters[0],
      activities: [
        { ...selectedCharacterActivity(DUALITY), canLead: false, canJoin: false },
        selectedCharacterActivity(DUALITY_MASTER, { modifierHashes: [200] }),
      ],
    };
    expect(buildDungeonDetails(DUALITY, [locked], locked.id, defs)).toBeUndefined();
    const mixed = buildDungeonDetails(DUALITY, [locked, characters[1]], locked.id, defs);
    expect(mixed?.progress.map((character) => character.complete)).toEqual([undefined, true]);
    expect(mixed?.variants).toEqual([]);
  });
});
