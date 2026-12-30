import { Search, SearchType } from '@destinyitemmanager/dim-api-types';
import {
  autocompleteTermSuggestions,
  filterSortRecentSearches,
  makeFilterComplete,
} from './autocomplete';
import { buildItemSearchConfig } from './items/item-search-filter';
import { FilterToken, lexer, quoteFilterString } from './query-parser';

/**
 * Given a string like "foo ba|r", find where the "|" is and remove it,
 * returning its index. This allows for readable test cases that depend on
 * cursor position. If the cursor should be at the end of the string, it can be
 * omitted entirely.
 */
function extractCaret(stringWithCaretPlaceholder: string): [caretIndex: number, query: string] {
  const caretIndex = stringWithCaretPlaceholder.indexOf('|');
  if (caretIndex === -1) {
    return [stringWithCaretPlaceholder.length, stringWithCaretPlaceholder];
  }
  return [caretIndex, stringWithCaretPlaceholder.replace('|', '')];
}

describe('autocompleteTermSuggestions', () => {
  const searchConfig = buildItemSearchConfig(2, 'en');
  const filterComplete = makeFilterComplete(searchConfig);

  test.each([
    ['exactperk:"onslau', 'exactperk:onslaught'],
    ["exactperk:'onslau", 'exactperk:onslaught'],
    ['exactperk:‘onslau', 'exactperk:onslaught'],
    ['exactperk:"king’s ran', 'exactperk:"king’s ransom"'],
  ])('completes a quoted perk prefix in %s', (query, expected) => {
    const config = { ...searchConfig, suggestions: [{ rawText: expected, plainText: expected }] };
    const suggestions = autocompleteTermSuggestions(
      query,
      query.length,
      makeFilterComplete(config),
      config,
    );
    expect(suggestions.map((suggestion) => suggestion.query.body)).toContain(expected);
  });

  const cases: [query: string, expected: string][] = [
    ['is:haspower is:b', 'is:haspower is:bow'],
    ['(is:blue ju|n)', '(is:blue tag:junk)'],
    ['is:bow is:v|oi', 'is:bow is:void'],
    ['season:>outl', 'season:>outlaw'],
    ['not(', 'Expected failure'],
    ['memento:', 'memento:any'],
    ['foo memento:', 'foo memento:any'],
    // Search within the value once a filter name has been typed
    ['is:gun', 'is:shotgun'],
    ['stat:rpm:>', 'stat:rpm:>='],
    ['stat:rpm:<', 'stat:rpm:<='],
    ['tag:ju', 'tag:junk'],
    ['-is:b', '-is:bow'],
    ['is:weapon or is:b', 'is:weapon or is:bow'],
    // A complete, non-freeform filter doesn't run on into the next word
    ['dupe:stats shot', 'dupe:stats is:shotgun'],
    ['(dupe:stats sho|)', '(dupe:stats is:shotgun)'],
    ['dupe:stats shotg', 'dupe:stats is:shotgun'],
    ['dupe:perks shotg', 'dupe:perks is:shotgun'],
    ['dupe:stats+perks shotg', 'dupe:stats+perks is:shotgun'],
    ['is:dupe shotg', 'is:dupe is:shotgun'],
    ['perkname:fate is:b', 'perkname:fate is:bow'],
    ['arctic is:b', 'arctic is:bow'],
    // Multiquery filters
    ['dupe:st', 'dupe:stats'],
    ['dupe:stats', 'dupe:stats+item'],
    ['dupe:stats+', 'dupe:stats+item'],
    ['dupe:stats+per', 'dupe:stats+perks'],
    ['dupe:stats+per is:b', 'dupe:stats+per is:bow'],
    // Odds and ends
    ['IS:B', 'is:bow'],
    ['not:b', 'not:bow'],
    ['season:<', 'season:<current'],
    ['/* note */ is:b', '/* note */ is:bow'],
    ['is:bow ', 'Expected failure'],
    ['-', 'Expected failure'],
    ['(is:bow)', 'Expected failure'],
  ];

  const plainStringCases: [query: string, mockCandidate: string][] = [['jotu', 'jötunn']];

  test.each(plainStringCases)(
    'autocomplete within query for plain string match {%s} - {%s}',
    (queryWithCaret, mockCandidate) => {
      const [caretIndex, query] = extractCaret(queryWithCaret);
      const candidates = autocompleteTermSuggestions(
        query,
        caretIndex,
        () => [`name:"${mockCandidate}"`],
        searchConfig,
      );
      expect(candidates).toMatchSnapshot();
    },
  );

  test.each(cases)(
    'autocomplete within query for {%s}',
    (queryWithCaret: string, expected: string) => {
      const [caretIndex, query] = extractCaret(queryWithCaret);
      const candidates = autocompleteTermSuggestions(
        query,
        caretIndex,
        filterComplete,
        searchConfig,
      );
      expect(candidates[0]?.query.body ?? 'Expected failure').toBe(expected);
    },
  );

  const multiWordCases: [query: string, expected: string][] = [
    ['arctic haz', 'name:"arctic haze"'],
    ['is:weapon arctic haz| -is:exotic', 'is:weapon name:"arctic haze" -is:exotic'],
    ['name:"arctic haz', 'name:"arctic haze"'],
    ["name:'arctic haz", 'name:"arctic haze"'],
    ['name:"foo" arctic haz', 'name:"foo" name:"arctic haze"'],
    ["ager's sce", 'name:"ager\'s scepter"'],
    ['the last word', 'name:"the last word"'],
    ['acd/0 fee', 'name:"acd/0 feedback fence"'],
    ['stat:rpm:200 first in, last', 'stat:rpm:200 name:"first in, last out"'],
    ['two-tail', 'name:"two-tailed fox"'],
    ['(is:a or is:b) and (is:c or multi w|)', '(is:a or is:b) and (is:c or name:"multi word")'],
    ['"rare curio" arctic haz', '"rare curio" name:"arctic haze"'],
    ['"rare curio" or arctic haz', '"rare curio" or name:"arctic haze"'],
    ['toil and trou', 'name:"toil and trouble"'],
    ['perkname:"fate of', 'perkname:"fate of all fools"'],
    ['perkname:fate of', 'perkname:"fate of all fools"'],
    ['rare curio or arctic haz', 'rare curio or name:"arctic haze"'],
    ['name:heritage arctic haze', 'name:heritage name:"arctic haze"'],
    ['adept pali', 'adept name:"the palindrome"'],
    ['is:arc toil and tr', 'is:arc name:"toil and trouble"'],
    ['dupe:stats arctic haz', 'dupe:stats name:"arctic haze"'],
    ['-arctic haz', '-name:"arctic haze"'],
    ['not arctic haz', 'not name:"arctic haze"'],
    ['is:bow or arctic haz', 'is:bow or name:"arctic haze"'],
    ['arctic ha|z is:bow', 'name:"arctic haze" is:bow'],
    ['arctic ', 'name:"arctic haze"'],
    ['name:“arctic haz', 'name:"arctic haze"'],
    ["name:'ager\\'s sce", 'name:"ager\'s scepter"'],
    ['name:"Arctic Haz', 'name:"arctic haze"'],
    ['((arctic haz', '((name:"arctic haze"'],
    ['is:bow "arctic haz', 'is:bow name:"arctic haze"'],
    ['arctic "haz', 'arctic name:"arctic haze"'],
    ['name:"arctic haze"', 'Expected failure'],
  ];

  // Item names the autocompleter should know about for the above multiWordCases to complete
  const itemNames = [
    'heritage',
    'arctic haze',
    "ager's scepter",
    'the last word',
    'acd/0 feedback fence',
    'first in, last out',
    'two-tailed fox',
    'multi word',
    'toil and trouble',
    'not forgotten',
    'fate of all fools',
    'the palindrome',
  ];

  // Mocked out filterComplete function that only knows item names
  const filterCompleteMock = ({ keyword, args }: Pick<FilterToken, 'keyword' | 'args'>) => {
    if (keyword === 'keyword') {
      keyword = 'name';
    }
    const result = itemNames.find((i) => i.includes(args));
    return result ? [`${keyword}:${quoteFilterString(result)}`] : [];
  };

  test.each(multiWordCases)(
    'autocomplete within multi-word query for {%s} should suggest {%s}',
    (queryWithCaret: string, expected: string) => {
      const [caretIndex, query] = extractCaret(queryWithCaret);
      const candidates = autocompleteTermSuggestions(
        query,
        caretIndex,
        filterCompleteMock,
        searchConfig,
      );
      expect(candidates[0]?.query.body ?? 'Expected failure').toBe(expected);
    },
  );
});

describe('filterSortRecentSearches', () => {
  const recentSearches: Search[] = [
    {
      query: 'recent saved',
      usageCount: 1,
      saved: true,
      lastUsage: Date.now(),
      type: SearchType.Item,
    },
    {
      query: 'yearold saved',
      usageCount: 1,
      saved: true,
      lastUsage: Date.now() - 365 * 24 * 60 * 60 * 1000,
      type: SearchType.Item,
    },
    {
      query: 'yearold unsaved',
      usageCount: 1,
      saved: false,
      lastUsage: Date.now() - 365 * 24 * 60 * 60 * 1000,
      type: SearchType.Item,
    },
    {
      query: 'yearold highuse',
      usageCount: 100,
      saved: false,
      lastUsage: Date.now() - 365 * 24 * 60 * 60 * 1000,
      type: SearchType.Item,
    },
    {
      query: 'dayold highuse',
      usageCount: 15,
      saved: false,
      lastUsage: Date.now() - 1 * 24 * 60 * 60 * 1000,
      type: SearchType.Item,
    },
    {
      query: 'dim api autosuggest',
      usageCount: 0,
      saved: false,
      lastUsage: 0,
      type: SearchType.Item,
    },
  ];

  for (let day = 0; day < 30; day++) {
    for (let usageCount = 1; usageCount < 10; usageCount++) {
      recentSearches.push({
        query: `${day} days old, ${usageCount} uses`,
        lastUsage: Date.now() - day * 24 * 60 * 60 * 1000,
        usageCount,
        saved: false,
        type: SearchType.Item,
      });
    }
  }

  const cases = [[''], ['high']];

  test.each(cases)('filter/sort recent searches for query |%s|', (query) => {
    const candidates = filterSortRecentSearches(query, recentSearches);
    expect(candidates.map((c) => c.query.fullText)).toMatchSnapshot();
  });

  const savedSearches: Search[] = [
    {
      query: 'is:patternunlocked -is:crafted',
      usageCount: 1,
      saved: true,
      lastUsage: Date.now(),
      type: SearchType.Item,
    },
    {
      query: '/* random-roll craftable guns */ is:patternunlocked -is:crafted',
      usageCount: 1,
      saved: true,
      lastUsage: Date.now() - 24 * 60 * 60 * 1000,
      type: SearchType.Item,
    },
  ];
  const highlightCases: string[] = ['', 'craft', 'craftable', 'crafted'];
  test.each(highlightCases)('check saved search highlighting for query |%s|', (query: string) => {
    const candidates = filterSortRecentSearches(query, savedSearches);
    expect(candidates).toMatchSnapshot();
  });
});

describe('filterComplete', () => {
  const searchConfig = buildItemSearchConfig(2, 'en');
  const filterComplete = makeFilterComplete(searchConfig);

  // Lex a term the way the autocompleter would
  function lexTerm(term: string): FilterToken {
    const [token] = lexer(term, { allowIncomplete: true });
    if (token?.type !== 'filter') {
      throw new Error(`Not a filter: ${term}`);
    }
    return token;
  }

  const terms = ['is:b', 'is:gun', 'jun', 'sni', 'stat:mob', 'stat', 'stat:', 'ote'];

  test.each(terms)('autocomplete terms for |%s|', (term) => {
    const candidates = filterComplete(lexTerm(term));
    expect(candidates).toMatchSnapshot();
  });
});
