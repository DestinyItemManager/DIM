import { validateWishListURLs } from './utils';
import { JsonWishList, parseWishListSource } from './wishlist-json';

const maxIncludes = 32;

function includeURL(value: unknown) {
  if (typeof value !== 'string' || value.includes('|')) {
    return;
  }
  const [url] = validateWishListURLs(value);
  if (url) {
    // Check the original URL, as converting a GitHub blob link drops credentials.
    const { username, password } = new URL(value);
    if (!username && !password) {
      return url.split('#', 1)[0];
    }
  }
}

/**
 * Fetch one level at a time, keeping the user's sources first and in order.
 * Imported files may reference other lists, but cannot add new trusted hosts.
 */
export async function loadWishListSources(
  urls: string[],
  read: (url: string, isInclude: boolean) => Promise<string>,
  onError: (url: string, error: unknown) => void,
) {
  const seen = new Set(urls.map((url) => url.split('#', 1)[0]));
  const limit = seen.size + maxIncludes;
  const files: [string, string | JsonWishList][] = [];
  let invalidInclude = false;
  let pending = [...seen];
  let isInclude = false;
  while (pending.length) {
    const batch = pending;
    pending = [];
    const results = await Promise.allSettled(
      batch.map(async (url) => parseWishListSource(await read(url, isInclude))),
    );
    isInclude = true;
    for (const [i, result] of results.entries()) {
      const url = batch[i];
      if (result.status === 'rejected') {
        onError(url, result.reason);
        continue;
      }
      const source = result.value;
      if (source === null) {
        onError(url, new Error('Invalid wish list JSON'));
        continue;
      }
      files.push([url, source]);
      if (typeof source === 'string') {
        continue;
      }
      for (const include of source.include) {
        const child = includeURL(include);
        if (child && seen.has(child)) {
          continue;
        }
        if (!child || seen.size >= limit) {
          invalidInclude = true;
          continue;
        }
        seen.add(child);
        pending.push(child);
      }
    }
  }
  return { files, invalidInclude };
}
