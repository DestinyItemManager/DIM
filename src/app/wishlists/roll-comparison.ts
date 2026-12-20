import { D2ManifestDefinitions } from 'app/destiny2/d2-definitions';
import { DimItem } from 'app/inventory/item-types';
import { weaponComponentPCHs } from 'app/search/d2-known-values';
import { normalizeToUnenhanced } from 'app/utils/perk-utils';
import { PlugCategoryHashes, StatHashes } from 'data/d2/generated-enums';
import { WishListRoll } from './types';
import { indexPerks, matchingMasterwork, selectPerks, WishListMatch } from './wishlists';

export interface ComparisonRow {
  socketIndex: number | 'masterwork';
  recommended: string;
  suggested?: boolean;
  extra?: boolean;
  ownedHash?: number;
  current?: string;
  state: 'equipped' | 'available' | 'missing' | 'unspecified';
}

export interface RollComparison {
  roll: WishListRoll;
  rows: ComparisonRow[];
  matched: number;
  total: number;
  activity?: 'PvE' | 'PvP';
  otherActivity?: RollComparison;
}

// Voltron often records the stat in an English note. Use explicit labels only,
// and keep the suggestion out of the wishlist matcher and inventory grades.
const masterworkNames = new Map([
  ['range', StatHashes.Range],
  ['handling', StatHashes.Handling],
  ['stability', StatHashes.Stability],
  ['reload', StatHashes.ReloadSpeed],
  ['reload speed', StatHashes.ReloadSpeed],
  ['impact', StatHashes.Impact],
  ['accuracy', StatHashes.Accuracy],
  ['charge time', StatHashes.ChargeTime],
  ['draw time', StatHashes.DrawTime],
  ['velocity', StatHashes.Velocity],
  ['blast radius', StatHashes.BlastRadius],
  ['shield duration', StatHashes.ShieldDuration],
]);

export function masterworkFromNotes(notes: string | undefined) {
  if (!notes) {
    return;
  }
  const suggestion =
    /\[MW:([^\]]+)\]/i.exec(notes)?.[1] ??
    /\brecommended (?:mw|masterwork)\s*[:-]([^.|\n]+)/i.exec(notes)?.[1];
  if (!suggestion) {
    return;
  }
  const stats = suggestion
    .toLowerCase()
    .split(/,\s*with\b/)[0]
    .split(/\/|\bor\b|,/)
    .map((name) => masterworkNames.get(name.trim()));
  return stats.every((stat) => stat !== undefined) ? stats : undefined;
}

// A shorter recommendation can have a more specific version in the same list.
// Never build a target by combining perks from different builds or activities.
function sameRecommendation(a: WishListRoll, b: WishListRoll) {
  const context = (roll: WishListRoll) =>
    (roll.tags ?? [])
      .map((tag) => tag.toLowerCase())
      .filter((tag) => !['godroll', 'excellent', 'good'].includes(tag))
      .sort()
      .join(',');
  return (
    a.itemHash === b.itemHash &&
    a.sourceWishListIndex === b.sourceWishListIndex &&
    a.title === b.title &&
    a.notes === b.notes &&
    context(a) === context(b)
  );
}

/** Compare one item on demand. A near miss must never become a wishlist match. */
export function compareWishListRolls(
  item: DimItem,
  rolls: WishListRoll[],
  defs: D2ManifestDefinitions,
  match?: WishListMatch,
): RollComparison | undefined {
  // A shared trait pair can have different barrels, magazines and masterworks
  // for each activity. Keep both targets and their scores independent.
  if (
    !match?.roll.masterworkStats &&
    match?.tags?.some((t) => t.toLowerCase() === 'pve') &&
    match.tags.some((t) => t.toLowerCase() === 'pvp')
  ) {
    const forActivity = (activity: 'PvE' | 'PvP') => {
      const tags = match.tags?.filter(
        (t) => !/^pv[ep]$/i.test(t) || t.toLowerCase() === activity.toLowerCase(),
      );
      const result = compareTarget(item, rolls, defs, { ...match, roll: { ...match.roll, tags } });
      return result && { ...result, activity };
    };
    const pve = forActivity('PvE');
    const pvp = forActivity('PvP');
    if (pve && pvp) {
      return pvp.matched > pve.matched
        ? { ...pvp, otherActivity: pve }
        : { ...pve, otherActivity: pvp };
    }
  }
  return compareTarget(item, rolls, defs, match);
}

function compareTarget(
  item: DimItem,
  rolls: WishListRoll[],
  defs: D2ManifestDefinitions,
  match?: WishListMatch,
): RollComparison | undefined {
  if (
    !item.bucket.inWeapons ||
    !item.sockets ||
    item.sockets.fromDefinitions ||
    match?.isUndesirable ||
    (match && !match.selectedPerks)
  ) {
    return;
  }
  const sockets = item.sockets.allSockets.filter((s) => s.isPerk);
  const options = indexPerks(sockets, true);
  const onWeapon = indexPerks(sockets);
  const owned = new Set(
    sockets.flatMap((s) => s.plugOptions.map((p) => normalizeToUnenhanced(p.plugDef.hash))),
  );
  const requiredPerks = match?.selectedPerks;
  const primary = item.masterworkInfo?.stats?.find((s) => s.isPrimary);
  let best: RollComparison | undefined;
  for (const roll of rolls) {
    if (
      !roll.isExpertMode ||
      roll.isUndesirable ||
      roll.itemHash !== item.hash ||
      roll.plugs.length > sockets.length ||
      (match ? !sameRecommendation(roll, match.roll) : roll.plugs.length < 2) ||
      (match?.roll.masterworkStats && roll !== match.roll)
    ) {
      continue;
    }
    // Prefer an owned alternative to a missing one. The regular matcher also
    // prefers active choices and requires distinct sockets for every group.
    const groups = roll.plugs.map((group) =>
      group.length > 1
        ? group.toSorted(
            (a, b) =>
              Number(owned.has(normalizeToUnenhanced(b))) -
              Number(owned.has(normalizeToUnenhanced(a))),
          )
        : group,
    );
    const selected = selectPerks(roll.plugs, onWeapon) ?? selectPerks(groups, options);
    if (
      !selected ||
      (requiredPerks &&
        !sockets.every((s) => {
          const required = requiredPerks.get(s.socketIndex);
          const choice = selected.get(s);
          return (
            !required ||
            (choice &&
              normalizeToUnenhanced(choice.plug.plugDef.hash) === normalizeToUnenhanced(required))
          );
        }))
    ) {
      continue;
    }

    const rows: ComparisonRow[] = [];
    let traits = 0;
    let components = 0;
    for (const socket of sockets) {
      const choice = selected.get(socket);
      if (!choice) {
        continue;
      }
      const { plug, group } = choice;
      const available = socket.plugOptions.includes(plug);
      // Extra requirements (e.g. an origin trait) are visible, but never replace
      // either standard trait, a barrel/magazine, or the primary masterwork.
      const category = (socket.plugged ?? plug).plugDef.plug.plugCategoryHash;
      let extra = true;
      if (category === PlugCategoryHashes.Frames) {
        traits++;
        extra = traits > 2;
      } else if (weaponComponentPCHs.has(category)) {
        components++;
        extra = components > 2;
      }
      const current = socket.actuallyPlugged ?? socket.plugged;
      const recommended = available
        ? plug.plugDef.displayProperties.name
        : [
            ...new Set(
              group.flatMap(
                (hash) =>
                  options
                    .get(normalizeToUnenhanced(hash))
                    ?.filter((p) => p.socket === socket)
                    .map((p) => p.plug.plugDef.displayProperties.name) ?? [],
              ),
            ),
          ].join(' / ');
      rows.push({
        socketIndex: socket.socketIndex,
        extra,
        ownedHash: available ? plug.plugDef.hash : undefined,
        recommended,
        current: current?.plugDef.displayProperties.name,
        state: !available
          ? 'missing'
          : current?.plugDef.hash === plug.plugDef.hash
            ? 'equipped'
            : 'available',
      });
    }
    if (
      !rows.some((row) => !row.extra && row.state !== 'missing') ||
      rows.some((row) => row.extra && row.state === 'missing')
    ) {
      continue;
    }
    const stats = roll.masterworkStats ?? masterworkFromNotes(roll.notes);
    if (stats) {
      const names = stats
        .map((hash) => defs.Stat.getOptional(hash)?.displayProperties.name)
        .filter(Boolean);
      if (!names.length) {
        continue;
      }
      const matchedStat = matchingMasterwork(item, stats);
      rows.push({
        socketIndex: 'masterwork',
        recommended: names.join(' / '),
        suggested: !roll.masterworkStats,
        current: (matchedStat ?? primary)?.name,
        state: matchedStat ? 'equipped' : 'missing',
      });
    }
    // A masterwork mentioned in prose is useful context, not a verified slot.
    const scored = rows.filter((row) => !row.suggested && !row.extra);
    const matched = scored.filter((row) => row.state !== 'missing').length;
    if (
      !best ||
      matched > best.matched ||
      (matched === best.matched && scored.length > best.total)
    ) {
      best = { roll, rows, matched, total: scored.length };
    }
  }
  if (best && primary && !best.rows.some((row) => row.socketIndex === 'masterwork')) {
    // Show the actual stat, but do not award or deduct a point without a target.
    best.rows.push({
      socketIndex: 'masterwork',
      recommended: '',
      current: primary.name,
      state: 'unspecified',
    });
  }
  return best;
}
