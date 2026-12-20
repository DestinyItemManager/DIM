/**
 * Re-download the Bungie.net responses in src/testing/data from a real account.
 *
 *   node build/update-test-data.ts <access-token> [api-key]
 *
 * The access token is the `accessToken.value` from the `authorization` entry in
 * DIM's localStorage. Bungie only accepts it together with the API key of the
 * app that issued it, so pass that app's API key as the second argument or in
 * BUNGIE_API_KEY. For a local dev server, both are in localStorage (`apiKey`).
 *
 * Every response is downloaded before anything is written. Each file is named
 * with today's date; older copies are deleted, and references to them
 * elsewhere in the repo are updated to the new names.
 */
import type {
  DestinyLinkedProfilesResponse,
  DestinyProfileResponse,
  DestinyProfileUserInfoCard,
  ServerResponse,
} from 'bungie-api-ts/destiny2';
import {
  BungieMembershipType,
  getLinkedProfiles,
  getProfile,
  getVendors,
} from 'bungie-api-ts/destiny2';
import type { HttpClientConfig } from 'bungie-api-ts/http';
import { getMembershipDataForCurrentUser } from 'bungie-api-ts/user';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { storesComponents, vendorsComponents } from '../src/app/bungie-api/destiny2-components.ts';

const [accessToken, apiKey = process.env.BUNGIE_API_KEY] = process.argv.slice(2);
if (!accessToken || !apiKey) {
  console.error('Usage: node build/update-test-data.ts <access-token> [api-key]');
  console.error('The API key can also be set in BUNGIE_API_KEY.');
  process.exit(1);
}

const repoRoot = path.resolve(import.meta.dirname, '..');
const dataDir = path.join(repoRoot, 'src/testing/data');
const d1DataDir = path.join(dataDir, 'd1');
const today = new Date().toLocaleDateString('sv'); // YYYY-MM-DD in local time

/** Matches the date stamp at the end of a data file's name. */
const datedFileRegex = /^(.+)-\d{4}-\d{2}-\d{2}\.json$/;

async function httpClient<T>(config: HttpClientConfig): Promise<T> {
  const url = new URL(config.url);
  for (const [key, value] of Object.entries(config.params ?? {})) {
    if (value !== undefined) {
      url.searchParams.set(key, Array.isArray(value) ? value.join(',') : String(value));
    }
  }
  console.log(`GET ${url.pathname}${url.search}`);
  const response = await fetch(url, {
    method: config.method,
    headers: { 'X-API-Key': apiKey!, Authorization: `Bearer ${accessToken}` },
  });
  const text = await response.text();
  let body: ServerResponse<unknown>;
  try {
    body = JSON.parse(text) as ServerResponse<unknown>;
  } catch {
    throw new Error(`${url.pathname}: HTTP ${response.status}: ${text.slice(0, 200)}`);
  }
  if (body.ErrorCode !== 1) {
    throw new Error(`${url.pathname}: ${body.ErrorStatus} (${body.ErrorCode}): ${body.Message}`);
  }
  return body as T;
}

function d1Get<T>(account: DestinyProfileUserInfoCard, pathSuffix: string) {
  return httpClient<ServerResponse<T>>({
    method: 'GET',
    url: `https://www.bungie.net/D1/Platform/Destiny/${account.membershipType}/${pathSuffix}`,
  });
}

/** Files to write, by absolute path. */
const files = new Map<string, unknown>();
function addFile(dir: string, prefix: string, data: unknown) {
  files.set(path.join(dir, `${prefix}-${today}.json`), data);
}

// Linked accounts, for the logged-in Bungie.net user. These are saved without
// the ServerResponse wrapper, which is how destiny-account.test.ts uses them.
const memberships = await getMembershipDataForCurrentUser(httpClient);
const bnetMembershipId = memberships.Response.bungieNetUser.membershipId;
const linkedProfiles: DestinyLinkedProfilesResponse = (
  await getLinkedProfiles(httpClient, {
    membershipId: bnetMembershipId,
    membershipType: BungieMembershipType.BungieNext,
    getAllMemberships: true,
  })
).Response;
addFile(dataDir, 'linkedaccounts', linkedProfiles);

// Destiny 2: the profile with the same components DIM loads, and the first
// character's vendors (the character d2-vendors.test.ts uses).
const d2Account =
  linkedProfiles.profiles.find((p) => p.isCrossSavePrimary) ??
  linkedProfiles.profiles.find((p) => !p.isOverridden);
if (!d2Account) {
  throw new Error('No Destiny 2 profile found for this account');
}
console.log(`D2 account: ${d2Account.displayName} (${d2Account.membershipId})`);
const d2Profile = await getProfile(httpClient, {
  destinyMembershipId: d2Account.membershipId,
  membershipType: d2Account.membershipType,
  components: storesComponents,
});
addFile(dataDir, 'profile', d2Profile);

const d2CharacterId = Object.keys(
  (d2Profile.Response as DestinyProfileResponse).characters.data ?? {},
)[0];
if (d2CharacterId) {
  const vendors = await getVendors(httpClient, {
    characterId: d2CharacterId,
    destinyMembershipId: d2Account.membershipId,
    membershipType: d2Account.membershipType,
    components: vendorsComponents,
  });
  addFile(dataDir, 'vendors', vendors);
} else {
  console.warn('The D2 profile has no characters, so vendors were not updated');
}

// Destiny 1: the same requests as getStores in destiny1-api.ts. D1 was only on
// PlayStation and Xbox, and its membership IDs are the same as in D2.
let d1Found = false;
for (const account of linkedProfiles.profiles) {
  if (
    account.membershipType !== BungieMembershipType.TigerPsn &&
    account.membershipType !== BungieMembershipType.TigerXbox
  ) {
    continue;
  }
  let d1Profile: ServerResponse<{
    data?: { characters: { characterBase: { characterId: string } }[] };
  }>;
  try {
    d1Profile = await d1Get(account, `Account/${account.membershipId}/`);
  } catch (e) {
    console.log(`No D1 account for ${account.membershipId}: ${(e as Error).message}`);
    continue;
  }
  if (!d1Profile.Response.data) {
    continue;
  }
  if (d1Found) {
    console.warn(`Skipping a second D1 account, ${account.membershipId}`);
    continue;
  }
  d1Found = true;
  console.log(`D1 account: ${account.displayName} (${account.membershipId})`);
  addFile(d1DataDir, 'd1profiles', d1Profile);
  addFile(d1DataDir, 'vault', await d1Get(account, 'MyAccount/Vault/'));

  for (const { characterBase } of d1Profile.Response.data.characters) {
    const characterPath = `Account/${account.membershipId}/Character/${characterBase.characterId}`;
    const prefix = `character-${characterBase.characterId}`;
    addFile(d1DataDir, `${prefix}-inventory`, await d1Get(account, `${characterPath}/Inventory/`));
    addFile(
      d1DataDir,
      `${prefix}-progression`,
      await d1Get(account, `${characterPath}/Progression/`),
    );
    // DIM carries on without advisors when this fails, so the tests should too.
    try {
      addFile(
        d1DataDir,
        `${prefix}-advisors`,
        await d1Get(account, `${characterPath}/Advisors/V2/`),
      );
    } catch (e) {
      console.warn(
        `Couldn't load advisors for ${characterBase.characterId}: ${(e as Error).message}`,
      );
    }
  }
}
if (!d1Found) {
  console.warn('No D1 account found, so the D1 data was not updated');
}

// Everything downloaded, so write it out and replace the older copies.
const writtenPrefixes = new Map<string, string>();
for (const [file, data] of files) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
  writtenPrefixes.set(
    path.join(path.dirname(file), path.basename(file).match(datedFileRegex)![1]),
    path.basename(file),
  );
  console.log(`Wrote ${path.relative(repoRoot, file)}`);
}

// Only replace the D1 files if this run found the D1 account.
const managedDirs = d1Found ? [dataDir, d1DataDir] : [dataDir];
for (const dir of managedDirs) {
  for (const oldName of fs.readdirSync(dir)) {
    const oldFile = path.join(dir, oldName);
    const match = oldName.match(datedFileRegex);
    if (!match || files.has(oldFile)) {
      continue;
    }
    const newName = writtenPrefixes.get(path.join(dir, match[1]));
    if (!newName && dir === dataDir) {
      // Not a kind of file this script writes
      continue;
    }
    fs.rmSync(oldFile);
    console.log(`Deleted ${path.relative(repoRoot, oldFile)}`);
    for (const referrer of filesReferencing(oldName)) {
      if (newName) {
        const contents = fs.readFileSync(referrer, 'utf-8');
        fs.writeFileSync(referrer, contents.replaceAll(oldName, newName));
        console.log(`Updated ${path.relative(repoRoot, referrer)} to use ${newName}`);
      } else {
        console.warn(`${path.relative(repoRoot, referrer)} still uses deleted ${oldName}`);
      }
    }
  }
}

/** Files tracked by git, outside the test data, that mention this name. */
function filesReferencing(name: string) {
  try {
    return execFileSync(
      'git',
      ['grep', '-l', '--fixed-strings', name, '--', '.', ':!src/testing/data'],
      { cwd: repoRoot, encoding: 'utf-8' },
    )
      .split('\n')
      .filter(Boolean)
      .map((f) => path.join(repoRoot, f));
  } catch {
    // git grep exits 1 when nothing matches
    return [];
  }
}
