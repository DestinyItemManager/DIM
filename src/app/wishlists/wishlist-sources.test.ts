import { toWishList } from './wishlist-file';
import { loadWishListSources } from './wishlist-sources';

const base = 'https://raw.githubusercontent.com/a/b/refs/heads/main/';
const root = `${base}root.json`;
const child = `${base}child.json`;
const legacy = `${base}legacy.txt`;
const bundle = (...include: unknown[]) => JSON.stringify({ format: 'wishlist.v1', include });

function unexpectedError(_url: string, error: unknown): never {
  throw error;
}

it('loads roots first, follows nested includes and fetches each list once even in cycles', async () => {
  const requests: [string, boolean][] = [];
  const leaf = `${base}leaf.json`;
  const lists: Record<string, string> = {
    [root]: bundle('https://github.com/a/b/blob/main/child.json', child, legacy),
    [legacy]: 'dimwishlist:item=1&perks=2',
    [child]: bundle(`${root}#cycle`, leaf),
    [leaf]: JSON.stringify({ data: [{ hash: 2, plugs: [[3]] }] }),
  };
  const result = await loadWishListSources(
    [root, legacy],
    async (url, isInclude) => {
      requests.push([url, isInclude]);
      return lists[url];
    },
    unexpectedError,
  );
  expect(result.invalidInclude).toBe(false);
  expect(requests).toEqual([
    [root, false],
    [legacy, false],
    [child, true],
    [leaf, true],
  ]);
  expect(toWishList(result.files).wishListRolls).toMatchObject([
    { itemHash: 1, sourceWishListIndex: 1 },
    { itemHash: 2, sourceWishListIndex: 3 },
  ]);
});

it('refuses unsafe includes while keeping valid siblings', async () => {
  const requests: string[] = [];
  const result = await loadWishListSources(
    [root],
    async (url) => {
      requests.push(url);
      return url === root
        ? bundle(
            null,
            'https://example.org/list.json',
            'http://raw.githubusercontent.com/a/b/main/plain.txt',
            'https://user@github.com/a/b/blob/main/creds.json',
            'https://user:pass@gist.githubusercontent.com/file',
            `${legacy}|${child}`,
            child,
          )
        : 'dimwishlist:item=1';
    },
    unexpectedError,
  );
  expect(result.invalidInclude).toBe(true);
  expect(requests).toEqual([root, child]);
});

it('bounds total included lists across levels, without counting user sources', async () => {
  const result = await loadWishListSources(
    [root, legacy],
    async (url) => {
      if (url === root) {
        return bundle(child);
      }
      return url === child
        ? bundle(...Array.from({ length: 32 }, (_, i) => base + i))
        : 'dimwishlist:item=1';
    },
    unexpectedError,
  );
  expect(result.invalidInclude).toBe(true);
  expect(result.files).toHaveLength(2 + 32);
});

it('reports failed requests and malformed JSON without losing other lists', async () => {
  const errors: string[] = [];
  const result = await loadWishListSources(
    [root, legacy],
    async (url) => {
      if (url === root) {
        return bundle(child, `${base}bad.json`);
      }
      if (url === child) {
        throw new Error('Offline');
      }
      return url === legacy ? 'dimwishlist:item=1' : '{';
    },
    (url) => errors.push(url),
  );
  expect(errors).toEqual([child, `${base}bad.json`]);
  expect(result.files.map(([url]) => url)).toEqual([root, legacy]);
});
