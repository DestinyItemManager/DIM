import { DimWishList, WishListInfo, WishListRoll } from './types';

export interface JsonWishList {
  info: Omit<WishListInfo, 'url' | 'numRolls' | 'dupeRolls'>;
  rolls: WishListRoll[];
  /** Each URL is checked separately at fetch time so a bad entry cannot hide valid siblings. */
  include: unknown[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isHash(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 0xffffffff;
}

function isHashGroup(value: unknown): value is number[] {
  return Array.isArray(value) && value.length > 0 && value.every(isHash);
}

function isStrings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() || undefined : undefined;
}

// Little Light encodes quality and activity in the same tag. If a build is
// GodPVE but only PVP, preserve that distinction as two recommendations.
function littleLightTags(tags: string[]): string[][] {
  const common = [];
  const modes = new Set<string>();
  const godModes = new Set<string>();
  for (const tag of tags) {
    const key = tag.toLowerCase().replace('-', '');
    if (key === 'godpve' || key === 'godpvp') {
      godModes.add(key === 'godpve' ? 'PvE' : 'PvP');
    } else if (key === 'pve' || key === 'pvp') {
      modes.add(key === 'pve' ? 'PvE' : 'PvP');
    } else if (key === 'mouse' || key === 'mnk') {
      common.push('MnK');
    } else if (key === 'controller') {
      common.push('Ctrl');
    } else {
      common.push(key === 'trash' ? 'Trash' : tag);
    }
  }
  if (!godModes.size) {
    return [[...common, ...modes]];
  }
  for (const mode of godModes) {
    modes.delete(mode);
  }
  const groups = [[...common, ...godModes, 'Godroll']];
  if (modes.size) {
    groups.push([...common, ...modes]);
  }
  return groups;
}

function parseRoll(
  entry: unknown,
  kind: 'itemRolls' | 'perkRolls' | 'categoryRolls' | 'data',
): WishListRoll[] {
  if (!isObject(entry)) {
    return [];
  }
  const { plugs, tags = [], intrinsic, categories, masterworkStats, hash } = entry;
  // Never drop just the malformed parts of a rule. That would make it
  // less restrictive, potentially giving every copy of an item a thumbs-up.
  if (
    !Array.isArray(plugs) ||
    !plugs.every(isHashGroup) ||
    !isStrings(tags) ||
    (masterworkStats !== undefined && !isHashGroup(masterworkStats)) ||
    (categories !== undefined && !isHashGroup(categories)) ||
    (intrinsic !== undefined && !isHash(intrinsic))
  ) {
    return [];
  }
  if (kind === 'categoryRolls' ? !categories : categories || intrinsic) {
    return [];
  }
  const isItem = kind === 'itemRolls' || kind === 'data';
  if ((hash !== undefined && !isHash(hash)) || isItem !== (hash !== undefined)) {
    return [];
  }
  // Little Light files can contain empty placeholders. Do not let an
  // unconstrained rule match every weapon.
  if (!plugs.length && (kind === 'data' || kind === 'perkRolls')) {
    return [];
  }
  const recommendedPerks = new Set(plugs.flat());
  const tagGroups = kind === 'data' ? littleLightTags(tags) : [tags];
  return tagGroups.map((tags) => ({
    itemHash: hash ?? DimWishList.WildcardItemId,
    weaponOnly: !isItem,
    isExpertMode: true,
    plugs,
    recommendedPerks,
    masterworkStats,
    categories,
    intrinsic,
    tags,
    isUndesirable: tags.some((tag) => tag.toLowerCase() === 'trash'),
    notes: text(entry.description) ?? text(entry.name),
    title: text(entry.originalWishlist),
  }));
}

// DIM's wishlist.v1 and Little Light's data[] share the same grouped plugs.
// Keep them grouped even for large lists; expanding all combinations is exponential.
export function parseWishListSource(contents: string): string | JsonWishList | null {
  const trimmed = contents.trimStart();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    return contents;
  }

  let data: unknown;
  try {
    data = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!isObject(data)) {
    return null;
  }
  const isDim = data.format === 'wishlist.v1';
  if (!isDim && (data.format !== undefined || !Array.isArray(data.data))) {
    return null;
  }
  const rolls: WishListRoll[] = [];
  const keys = isDim ? (['itemRolls', 'perkRolls', 'categoryRolls'] as const) : (['data'] as const);
  for (const kind of keys) {
    if (Array.isArray(data[kind])) {
      for (const entry of data[kind]) {
        for (const roll of parseRoll(entry, kind)) {
          rolls.push(roll);
        }
      }
    }
  }
  const info: JsonWishList['info'] = {
    title: text(data.name),
    description: text(data.description),
  };
  if (Array.isArray(data.authors)) {
    info.authors = data.authors.flatMap((author: unknown) =>
      isObject(author) && typeof author.name === 'string'
        ? [{ name: author.name, url: text(author.url) }]
        : [],
    );
  }
  if (typeof data.createdTime === 'number' && Number.isSafeInteger(data.createdTime)) {
    info.createdTime = data.createdTime;
  }
  if (typeof data.updatedTime === 'number' && Number.isSafeInteger(data.updatedTime)) {
    info.updatedTime = data.updatedTime;
  }
  return { info, rolls, include: isDim && Array.isArray(data.include) ? data.include : [] };
}
