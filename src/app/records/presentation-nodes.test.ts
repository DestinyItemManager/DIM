import {
  DestinyCollectibleDefinition,
  DestinyCollectibleState,
  DestinyProfileResponse,
  DestinyScope,
} from 'bungie-api-ts/destiny2';
import { getCollectibleState } from './presentation-nodes';

const collectibleHash = 1234;

function characterCollectibles(
  ...states: (DestinyCollectibleState | undefined)[]
): DestinyProfileResponse {
  return {
    characterCollectibles: {
      data: Object.fromEntries(
        states.map((state, i) => [
          `character${i}`,
          { collectibles: state === undefined ? {} : { [collectibleHash]: { state } } },
        ]),
      ),
    },
  } as unknown as DestinyProfileResponse;
}

const cases: [
  name: string,
  scope: DestinyScope,
  profile: DestinyProfileResponse,
  expected: DestinyCollectibleState | undefined,
][] = [
  [
    'profile-scoped collectible',
    DestinyScope.Profile,
    {
      profileCollectibles: {
        data: { collectibles: { [collectibleHash]: { state: DestinyCollectibleState.None } } },
      },
    } as unknown as DestinyProfileResponse,
    DestinyCollectibleState.None,
  ],
  [
    'profile-scoped collectible missing from the profile',
    DestinyScope.Profile,
    { profileCollectibles: { data: { collectibles: {} } } } as unknown as DestinyProfileResponse,
    undefined,
  ],
  [
    'character-scoped collectible acquired on one character',
    DestinyScope.Character,
    characterCollectibles(DestinyCollectibleState.NotAcquired, DestinyCollectibleState.None),
    DestinyCollectibleState.None,
  ],
  [
    'character-scoped collectible not acquired anywhere',
    DestinyScope.Character,
    characterCollectibles(DestinyCollectibleState.NotAcquired, DestinyCollectibleState.NotAcquired),
    DestinyCollectibleState.NotAcquired,
  ],
  // This happens when the manifest has collectibles that are newer than the
  // profile data, and used to crash the Records page.
  [
    'character-scoped collectible missing from some characters',
    DestinyScope.Character,
    characterCollectibles(undefined, DestinyCollectibleState.None),
    DestinyCollectibleState.None,
  ],
  [
    'character-scoped collectible missing from every character',
    DestinyScope.Character,
    characterCollectibles(undefined, undefined),
    undefined,
  ],
];

test.each(cases)('%s', (_name, scope, profile, expected) => {
  const collectibleDef = { hash: collectibleHash, scope } as DestinyCollectibleDefinition;
  expect(getCollectibleState(collectibleDef, profile)).toBe(expected);
});
