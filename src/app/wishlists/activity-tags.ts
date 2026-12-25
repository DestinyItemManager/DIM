// Some Voltron tags combine grade and activity. If a build is
// GodPVE but only PVP, preserve that distinction as two recommendations.
export function activityTags(tags: string[]): string[][] {
  if (!tags.some((tag) => /^(?:god-?pv[ep]|pv[ep]-?god)$/i.test(tag))) {
    return [tags];
  }
  const common = [];
  const modes = new Set<string>();
  const godModes = new Set<string>();
  for (const tag of tags) {
    const key = tag.toLowerCase().replace('-', '');
    if (key === 'godpve' || key === 'godpvp' || key === 'pvegod' || key === 'pvpgod') {
      godModes.add(key.includes('pve') ? 'PvE' : 'PvP');
    } else if (key === 'pve' || key === 'pvp') {
      modes.add(key === 'pve' ? 'PvE' : 'PvP');
    } else {
      common.push(tag);
    }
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
