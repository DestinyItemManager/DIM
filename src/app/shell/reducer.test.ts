import { beforeAll, jest } from '@jest/globals';

// Native ESM: use unstable_mockModule + dynamic import for mocking ES modules.
// shell/reducer.ts imports isPhonePortraitFromMediaQuery from
// app/utils/media-queries, which imports the store, which imports this
// reducer again - a cycle that only breaks when the reducer is imported
// directly (as here) rather than through the store. The reducer only uses
// it for the initial state, and these tests pass explicit state, so stub it.
let shell: typeof import('./reducer').shell;
let setSearchQuery: typeof import('./actions').setSearchQuery;
let toggleSearchResults: typeof import('./actions').toggleSearchResults;
type ShellState = import('./reducer').ShellState;

beforeAll(async () => {
  jest.unstable_mockModule('app/utils/media-queries', () => ({
    isPhonePortraitFromMediaQuery: () => false,
  }));

  shell = (await import('./reducer')).shell;
  ({ setSearchQuery, toggleSearchResults } = await import('./actions'));
});

function phoneState(overrides: Partial<ShellState> = {}): ShellState {
  return {
    isPhonePortrait: true,
    searchQuery: '',
    searchQueryVersion: 0,
    searchResultsOpen: false,
    loadingMessages: [],
    routerLocation: '',
    bungieAlerts: [],
    ...overrides,
  };
}

describe('shell reducer: searchResultsOpen on mobile', () => {
  it('does not open the sheet when a query is first entered on phone portrait', () => {
    // The sheet is opened by the SearchBar's Enter key / the item actions
    // dropdown, not by typing itself; typing only preserves an open sheet.
    const state = shell(phoneState(), setSearchQuery('is:weapon'));
    expect(state.searchQuery).toBe('is:weapon');
    expect(state.searchResultsOpen).toBe(false);
  });

  it('keeps an explicitly opened sheet open while the query is edited', () => {
    const state = shell(
      phoneState({ searchQuery: 'is:weapon', searchResultsOpen: true }),
      setSearchQuery('is:weapon is:handcannon'),
    );
    expect(state.searchResultsOpen).toBe(true);
  });

  it('closes the search results sheet when the query is cleared on phone portrait', () => {
    const state = shell(
      phoneState({ searchQuery: 'is:weapon', searchResultsOpen: true }),
      setSearchQuery(''),
    );
    expect(state.searchQuery).toBe('');
    expect(state.searchResultsOpen).toBe(false);
  });

  it('closes the search results sheet when the query is reset on a route change', () => {
    // Header dispatches setSearchQuery('') on every pathname change, so a
    // search made on another page must not leave the sheet open (showing
    // every item) once the query is reset on arrival at Inventory.
    const searched = shell(phoneState(), setSearchQuery('is:weapon'));
    expect(searched.searchQuery).toBe('is:weapon');
    const reset = shell(searched, setSearchQuery(''));
    expect(reset.searchQuery).toBe('');
    expect(reset.searchResultsOpen).toBe(false);
  });

  it('does not open the search results sheet when a query is first entered on desktop', () => {
    const state = shell(phoneState({ isPhonePortrait: false }), setSearchQuery('is:weapon'));
    expect(state.searchResultsOpen).toBe(false);
  });

  it('keeps an explicitly opened sheet open when the query is edited on desktop', () => {
    const state = shell(
      phoneState({ isPhonePortrait: false, searchQuery: 'is:weapon', searchResultsOpen: true }),
      setSearchQuery('is:weapon is:handcannon'),
    );
    expect(state.searchResultsOpen).toBe(true);
  });

  it('closes the search results sheet when the query is cleared on desktop', () => {
    const state = shell(
      phoneState({ isPhonePortrait: false, searchQuery: 'is:weapon', searchResultsOpen: true }),
      setSearchQuery(''),
    );
    expect(state.searchResultsOpen).toBe(false);
  });

  it('does not change searchResultsOpen when the query is unchanged', () => {
    const state = phoneState({ searchQuery: 'is:weapon', searchResultsOpen: true });
    expect(shell(state, setSearchQuery('is:weapon'))).toBe(state);
  });

  it('still toggles the sheet explicitly', () => {
    const opened = shell(phoneState(), toggleSearchResults(true));
    expect(opened.searchResultsOpen).toBe(true);
    const closed = shell(opened, toggleSearchResults(false));
    expect(closed.searchResultsOpen).toBe(false);
    const toggled = shell(closed, toggleSearchResults());
    expect(toggled.searchResultsOpen).toBe(true);
  });

  it('does not open the sheet when a query is set while already searching on phone portrait', () => {
    const state = shell(
      phoneState({ searchQuery: 'is:weapon' }),
      setSearchQuery('is:weapon is:handcannon'),
    );
    expect(state.searchResultsOpen).toBe(false);
  });

  it('does not reopen the sheet when a query is set from empty on phone portrait', () => {
    // Regression test for #9275: the old reducer opened the sheet whenever
    // the previous query was empty, so a stale debounced update (or a
    // re-dispatch of the same query) could reopen it after the Header
    // reset the query on navigation, leaving it open with a blank bar.
    const state = shell(phoneState(), setSearchQuery('is:weapon'));
    expect(state.searchResultsOpen).toBe(false);
  });

  it('keeps the sheet closed when the query is reset from an open sheet', () => {
    // The exact #9275 sequence: search on another page (sheet open), then
    // Header's pathname effect resets the query to '' on arrival at Inventory.
    const searched = shell(
      phoneState({ searchQuery: 'is:weapon', searchResultsOpen: true }),
      setSearchQuery('is:weapon is:handcannon'),
    );
    expect(searched.searchResultsOpen).toBe(true);
    const reset = shell(searched, setSearchQuery(''));
    expect(reset.searchQuery).toBe('');
    expect(reset.searchResultsOpen).toBe(false);
  });
});
