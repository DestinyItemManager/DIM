import { Search } from '@destinyitemmanager/dim-api-types';
import { compact, uniqBy } from 'app/utils/collections';
import { chainComparator, compareBy, reverseComparator } from 'app/utils/comparators';
import { ArmoryEntry, getArmorySuggestions } from './armory-search';
import { filterDescriptionText } from './filter-description';
import { canonicalFilterFormats } from './filter-types';
import { FilterToken, lexer, makeCommentString, parseQuery } from './query-parser';
import { FiltersMap, SearchConfig, Suggestion } from './search-config';
import { normalizeQuotes, plainString } from './text-utils';

/** The autocompleter/dropdown will suggest different types of searches */
export const enum SearchItemType {
  /** Searches from your history */
  Recent,
  /** Explicitly saved searches */
  Saved,
  /** Searches suggested by DIM Sync but not part of your history */
  Suggested,
  /** Generated autocomplete searches */
  Autocomplete,
  /** Open help */
  Help,
  /** Open the armory view for a page */
  ArmoryEntry,
}

export interface SearchQuery {
  /** The full text of the query */
  fullText: string;
  /** The query's top-level comment */
  header?: string;
  /** The query text excluding the top-level comment */
  body: string;
  /** Help text */
  helpText?: string;
}

interface BaseSearchItem {
  type: SearchItemType;
  /** The suggested query */
  query: SearchQuery;
  /** An optional part of the query that will be highlighted */
  highlightRange?: {
    section: 'header' | 'body';
    /** The indices of the first and last character that should be highlighted */
    range: [number, number];
  };
}

export interface ArmorySearchItem extends BaseSearchItem {
  type: SearchItemType.ArmoryEntry;
  armoryItem: ArmoryEntry;
}

/** An item in the search autocompleter */
export type SearchItem =
  | ArmorySearchItem
  | (BaseSearchItem & {
      type: Exclude<SearchItemType, SearchItemType.ArmoryEntry>;
    });

/** matches a keyword that's probably a math comparison, but not with a value on the RHS */
const mathCheck = /[\d<>=]$/;

/**
 * Produce a memoized autocompleter function that takes search text plus a list of recent/saved searches
 * and produces the contents of the autocomplete list.
 */
export default function createAutocompleter<I, FilterCtx, SuggestionsCtx>(
  searchConfig: SearchConfig<I, FilterCtx, SuggestionsCtx>,
  armoryEntries: ArmoryEntry[] | undefined,
) {
  const filterComplete = makeFilterComplete(searchConfig);

  return (
    query: string,
    caretIndex: number,
    recentSearches: Search[],
    includeArmory?: boolean,
    maxResults = 7,
  ): SearchItem[] => {
    // If there's a query, it's always the first entry
    const queryItem: SearchItem | undefined = query
      ? {
          type: SearchItemType.Autocomplete,
          query: {
            fullText: query,
            body: query,
          },
        }
      : undefined;
    // Generate completions of the current search
    const filterSuggestions = autocompleteTermSuggestions(
      query,
      caretIndex,
      filterComplete,
      searchConfig,
    );

    // Recent/saved searches
    const recentSearchItems = filterSortRecentSearches(query, recentSearches);

    // Help is always last...
    // Add an item for opening the filter help
    const helpItem: SearchItem = {
      type: SearchItemType.Help,
      query: {
        // use query as the text so we don't change text when selecting it
        fullText: query || '',
        body: query || '',
      },
    };

    const armorySuggestions = includeArmory
      ? getArmorySuggestions(armoryEntries, query, searchConfig.language)
      : [];

    // mix them together
    return [
      ...uniqBy(
        compact([queryItem, ...filterSuggestions, ...recentSearchItems]),
        (i) => i.query.fullText,
      ).slice(0, maxResults),
      ...armorySuggestions,
      helpItem,
    ];
  };
}

// TODO: this should probably be different when there's a query vs not. With a query
// it should sort on how closely you match, while without a query it's just offering
// you your "favorite" searches.
export const recentSearchComparator = reverseComparator(
  chainComparator<Search>(
    // Saved searches before recents
    compareBy((s) => s.saved),
    compareBy((s) => frecency(s.usageCount, s.lastUsage)),
  ),
);

/**
 * "Frecency" combines frequency and recency to form a ranking score from [0,1].
 * Note that our usages aren't individually tracked, so they never expire.
 */
function frecency(usageCount: number, lastUsedTimestampMillis: number) {
  // We just multiply them together with equal weight, but we may want to weight them differently in the future.
  return normalizeUsage(usageCount) * normalizeRecency(lastUsedTimestampMillis);
}

/**
 * A sigmoid normalization function that normalizes usages to [0,1]. After 10 uses it's all the same.
 * https://www.desmos.com/calculator/fxi9thkuft
 */
//
function normalizeUsage(val: number) {
  const z = 0.4;
  const k = 0.5;
  const t = 0.9;
  return (1 + t) / (1 + Math.exp(-k * (val - z))) - t;
}

/**
 * An exponential decay score based on the age of the last usage.
 * https://www.desmos.com/calculator/3jfqccibdn
 */
//
function normalizeRecency(timestamp: number) {
  const days = (Date.now() - timestamp) / (1000 * 60 * 60 * 24);
  const halfLife = 14; // two weeks
  return Math.pow(2, -days / halfLife);
}

export function filterSortRecentSearches(query: string, recentSearches: Search[]): SearchItem[] {
  // Recent/saved searches
  const qLower = query.toLowerCase();
  const recentSearchesForQuery = query
    ? recentSearches.filter((s) => {
        const sQueryLower = s.query.toLowerCase();
        return sQueryLower !== qLower && sQueryLower.includes(qLower);
      })
    : Array.from(recentSearches);

  return recentSearchesForQuery.sort(recentSearchComparator).map((s) => {
    const ast = parseQuery(s.query);
    const topLevelComment = ast.comment && makeCommentString(ast.comment);
    const result: SearchItem = {
      type: s.saved
        ? SearchItemType.Saved
        : s.usageCount > 0
          ? SearchItemType.Recent
          : SearchItemType.Suggested,
      query: {
        fullText: s.query,
        header: ast.comment,
        body: topLevelComment ? s.query.substring(topLevelComment.length).trim() : s.query,
      },
    };

    // highlight the matched range of the query
    if (query) {
      if (result.query.header) {
        const index = result.query.header.toLowerCase().indexOf(qLower);
        if (index !== -1) {
          result.highlightRange = {
            section: 'header',
            range: [index, index + query.length],
          };
        }
      }
      if (!result.highlightRange) {
        const index = result.query.body.toLowerCase().indexOf(qLower);
        if (index !== -1) {
          result.highlightRange = {
            section: 'body',
            range: [index, index + query.length],
          };
        }
      }
    }

    return result;
  });
}

const caretEndRegex = /[\s)]|$/;

/**
 * Find the positions of the "incomplete" filter segments of the query before the caretIndex.
 *
 * For example, given the query (with the caret at |):
 * name:foo bar| baz
 * This should return [{ keyword: "name", args: "foo bar", startIndex: 0 }, { keyword: "keyword", args: "bar", startIndex: 9 }]
 *
 * @returns the filters at various points that could be incomplete filters
 */
function findTerms<I, FilterCtx, SuggestionsCtx>(
  queryUpToCaret: string,
  searchConfig: SearchConfig<I, FilterCtx, SuggestionsCtx>,
): Pick<FilterToken, 'startIndex' | 'keyword' | 'args'>[] {
  // Find the indexes where any incomplete filter starts. For example if the query is:
  // name:"foo" bar baz
  // then the open keywords are "bar baz" and "baz"
  let firstTokens: FilterToken[] = [];
  // Whether the last filter takes freeform text, so the next bare word could be part of it
  let extendable = false;
  try {
    // We can use the query lexer for this to scan through tokens in the query without parsing the whole AST.
    // allowIncomplete keeps unmatched quotes as a token, because that's *definitely* something to autocomplete!
    for (const token of lexer(queryUpToCaret, { allowIncomplete: true })) {
      switch (token.type) {
        // We're trying to complete any filter. Maybe it's actually complete, which is OK because we just won't return a suggestion
        case 'filter': {
          // Ignore complete quoted tokens, they're definitively finished.
          if (token.quoted && !token.incomplete) {
            firstTokens = [];
            extendable = false;
            break;
          }
          const bareWord = token.keyword === 'keyword' && !token.quoted;
          firstTokens = bareWord && extendable ? [...firstTokens, token] : [token];
          extendable =
            !token.quoted &&
            canonicalFilterFormats(
              searchConfig.filtersMap.kvFilters[token.keyword]?.format,
            ).includes('freeform');
          break;
        }
        case 'and':
        case 'or':
        case 'implicit_and':
          // ignore these - they neither start an incomplete filter section, nor end it
          break;
        default:
          // reset, we saw something that's definitely not part of a filter
          firstTokens = [];
          extendable = false;
          break;
      }
    }
  } catch {
    return [];
  }
  // After a space, only a freeform term can still be in progress
  if (!extendable && /\s$/.test(queryUpToCaret)) {
    return [];
  }

  // A multi-word term's value is its first token's value plus the rest of the text
  const normalized = normalizeQuotes(queryUpToCaret.toLowerCase());
  return firstTokens.map((token) => ({
    startIndex: token.startIndex,
    keyword: token.keyword,
    args: token.args + normalized.slice(token.startIndex + token.length),
  }));
}

/**
 * Given a query and a cursor position, isolate the term that's being typed and offer reformulated queries
 * that replace that term with one from our filterComplete function.
 */
export function autocompleteTermSuggestions<I, FilterCtx, SuggestionsCtx>(
  query: string,
  caretIndex: number,
  filterComplete: (term: Pick<FilterToken, 'keyword' | 'args'>) => string[],
  searchConfig: SearchConfig<I, FilterCtx, SuggestionsCtx>,
): SearchItem[] {
  if (!query) {
    return [];
  }

  // Seek to the end of the current part
  caretIndex = (caretEndRegex.exec(query.slice(caretIndex))?.index || 0) + caretIndex;

  const queryUpToCaret = query.slice(0, caretIndex);
  // Find the first index that gives us suggestions and return those suggestions
  for (const term of findTerms(queryUpToCaret, searchConfig)) {
    const index = term.startIndex;
    const base = query.slice(0, index);
    const candidates = filterComplete(term);

    // new query is existing query minus match plus suggestion
    const result = candidates.map((word): SearchItem => {
      const filterDef = findFilter(word, searchConfig.filtersMap);
      const newQuery = base + word + query.slice(caretIndex);
      const helpText: string | undefined = filterDef
        ? filterDescriptionText(filterDef.description)
        : undefined;
      return {
        query: {
          fullText: newQuery,
          body: newQuery,
          helpText: helpText?.replace(/\.$/, ''),
        },
        type: SearchItemType.Autocomplete,
        highlightRange: {
          section: 'body',
          range: [index, index + word.length],
        },
      };
    });
    if (result.length) {
      return result;
    }
  }
  return [];
}

function findFilter<I, FilterCtx, SuggestionsCtx>(
  term: string,
  filtersMap: FiltersMap<I, FilterCtx, SuggestionsCtx>,
) {
  const parts = term.split(':');
  const filterName = parts[0];
  const filterValue = parts[1];
  // "is:" filters are slightly special cased
  return filterName === 'is' ? filtersMap.isFilters[filterValue] : filtersMap.kvFilters[filterName];
}

/**
 * Lexed suggestions, by text. Lexing every suggestion up front is slow, and the
 * suggestions barely change when the search config is rebuilt, so each is lexed
 * only when first needed.
 */
const lexedSuggestions = new Map<string, Pick<FilterToken, 'keyword' | 'args'>>();

/** Lex a suggestion like `name:"arctic haze"` into its filter name and value */
function lexSuggestion(text: string): Pick<FilterToken, 'keyword' | 'args'> {
  let lexed = lexedSuggestions.get(text);
  if (!lexed) {
    lexed = { keyword: 'keyword', args: text };
    try {
      const token = lexer(text, { allowIncomplete: true }).next().value;
      if (token?.type === 'filter') {
        lexed = { keyword: token.keyword, args: token.args };
      }
    } catch {
      // Not a valid filter, just match it as text
    }
    lexedSuggestions.set(text, lexed);
  }
  return lexed;
}

/** Don't match `is:b` in the middle of `is:craftable`, but do match `is:gun` in `is:shotgun`. */
const minMidValueMatchLength = 3;

/**
 * A suggestion that matched what the user typed, plus where it matched. The
 * suggestion is what we offer; the rest is only used to sort candidates.
 */
interface Candidate {
  suggestion: Suggestion;
  /**
   * Whether the typed text matched at a term start or segment start, e.g.
   * "arm" in "is:armor" rather than in "is:sidearm". These sort first.
   */
  matchedStart: boolean;
  /**
   * Characters left to type after the match. For is/not, fewer sorts first, so
   * "is:armor" comes before "is:armormod".
   */
  remaining: number;
}

/**
 * This builds a filter-complete function that uses the given search config's keywords to
 * offer autocomplete suggestions for a partially typed term.
 */
export function makeFilterComplete<I, FilterCtx, SuggestionsCtx>(
  searchConfig: SearchConfig<I, FilterCtx, SuggestionsCtx>,
) {
  const multiqueryTermsLookup: NodeJS.Dict<string[]> = {};
  for (const filter of Object.values(searchConfig.filtersMap.kvFilters)) {
    if (canonicalFilterFormats(filter.format).includes('multiquery')) {
      for (const k of filter.keywords) {
        (multiqueryTermsLookup[k] ??= []).push(...(filter.suggestions ?? []));
      }
    }
  }
  // TODO: also search filter descriptions
  return (typedTerm: Pick<FilterToken, 'keyword' | 'args'>): string[] => {
    const term = { ...typedTerm, args: plainString(typedTerm.args, searchConfig.language) };
    const bareWord = term.keyword === 'keyword';
    const typedPlain = bareWord ? term.args : `${term.keyword}:${term.args}`;
    if (!typedPlain) {
      return [];
    }

    // because we are fighting against other elements for space in the suggestion dropdown,
    // we will entirely skip "not" and "<" and ">" and "<=" and ">=" suggestions,
    // unless the user seems to explicity be working toward them
    const hasNotModifier = typedPlain.startsWith('not');
    const includesAdvancedMath =
      typedPlain.endsWith(':') || typedPlain.endsWith('<') || typedPlain.endsWith('>');
    const filterLowPrioritySuggestions = (s: Suggestion) =>
      (hasNotModifier || !s.plainText.startsWith('not:')) &&
      (includesAdvancedMath || !/[<>]=?$/.test(s.plainText));

    const candidates: Candidate[] = [];
    for (const suggestion of searchConfig.suggestions) {
      if (!filterLowPrioritySuggestions(suggestion)) {
        continue;
      }
      // for most searches (non-string-based), if there's already a colon typed,
      // we are on a path through known terms, not wildly guessing, so we only match
      // from beginning of the typed string, instead of middle snippets from suggestions.

      // this way, "stat:" matches "stat:" but not "basestat:"
      // and "stat" matches "stat:" and "basestat:"
      let haystack = suggestion.plainText;
      if (!bareWord) {
        // Checking the prefix first means we only lex this filter's suggestions
        if (!haystack.startsWith(`${term.keyword}:`)) {
          continue;
        }
        // these filters might include quotes, so we lex them into two text segments to ignore quotes & colon
        // i.e. `name:test` can find `name:"test item"`
        haystack = lexSuggestion(haystack).args;
      }
      const index = haystack.indexOf(term.args);
      if (index === 0 || (index > 0 && (bareWord || term.args.length >= minMidValueMatchLength))) {
        candidates.push({
          suggestion,
          matchedStart: index === 0 || (bareWord && index === haystack.indexOf(':') + 1),
          remaining: haystack.length - index - term.args.length,
        });
      }
    }

    // TODO: sort this first?? it depends on term in one place

    const multiqueryTerms = multiqueryTermsLookup[term.keyword];
    if (multiqueryTerms) {
      // For multiquery filters, if the user has typed a + (or hasn't typed
      // anything) they're looking to add another query term, so offer to append
      // one.
      const segments = term.args.split('+');
      let typing = segments.pop()!;
      const existingTerms = segments.filter((t) => multiqueryTerms.includes(t));
      if (multiqueryTerms.includes(typing)) {
        existingTerms.push(typing);
        typing = '';
      }
      const stem = `${term.keyword}:${existingTerms.map((t) => `${t}+`).join('')}`;
      for (const t of multiqueryTerms) {
        const index = t.indexOf(typing);
        if (!existingTerms.includes(t) && index !== -1) {
          const newTerm = stem + t;
          candidates.push({
            suggestion: { rawText: newTerm, plainText: newTerm },
            matchedStart: index === 0,
            remaining: t.length - index - typing.length,
          });
        }
      }
    }

    candidates.sort(
      chainComparator(
        // ---------------
        // assumptions based on user behavior. beyond the "contains" filter above, considerations like
        // "the user is probably typing the begining of the filter name, not the middle"
        // ---------------

        // prioritize terms where we are typing the beginning of, ignoring the stem:
        // 'stat' -> 'stat:' before 'basestat:'
        // 'arm' -> 'is:armor' before 'is:sidearm'
        // but only for top level stuff (we want examples like 'basestat:' before 'stat:rpm:')
        compareBy(
          ({ suggestion, matchedStart }) =>
            colonCount(suggestion.plainText) > 1
              ? 1 // last if it's a big one like 'stat:rpm:'
              : matchedStart
                ? -1 // first if it's a term start or segment start
                : 0, // mid otherwise
        ),

        // ---------------
        // once we have accounted for high level assumptions about user input,
        // make some opinionated choices about which filters are a priority
        // ---------------

        // tags are UGC and therefore important
        compareBy(({ suggestion }) => !suggestion.plainText.startsWith('tag:')),

        // push "not" and "<=" and ">=" to the bottom if they are present
        // we discourage "not", and "<=" and ">=" are highly discoverable from "<" and ">"
        compareBy(
          ({ suggestion: { plainText } }) =>
            plainText.startsWith('not:') || plainText.includes(':<=') || plainText.includes(':>='),
        ),

        // sort more-basic incomplete terms (fewer colons) to the front
        // i.e. suggest "stat:" before "stat:magazine:"
        compareBy(({ suggestion: { plainText } }) =>
          plainText.startsWith('is:') ? 0 : colonCount(plainText),
        ),

        // for is/not, prioritize words with less left to type,
        // so "is:armor" comes before "is:armormod".
        // but only is/not, not other list-based suggestions,
        // otherwise it prioritizes "dawn" over "redwar" after you type "season:"
        // which i am not into.
        compareBy(({ suggestion: { plainText }, remaining }) =>
          plainText.startsWith('not:') || plainText.startsWith('is:') ? remaining : 0,
        ),

        // sort incomplete terms (ending with ':') to the front
        compareBy(({ suggestion }) => !suggestion.plainText.endsWith(':')),

        // (within the math operators that weren't shoved to the far bottom,)
        // push math operators to the front for things like "masterwork:"
        compareBy(({ suggestion }) => !mathCheck.test(suggestion.plainText)),
      ),
    );

    // we will always add in (later) a suggestion of "what you've already typed so far"
    // so prevent "what's been typed" from appearing in the returned suggestions from this function
    const deDuped = new Set(candidates.map(({ suggestion }) => suggestion.rawText));
    deDuped.delete(typedPlain);
    return [...deDuped];
  };
}

function colonCount(s: string) {
  let count = 0;
  for (const c of s) {
    if (c === ':') {
      count++;
    }
  }
  return count;
}
