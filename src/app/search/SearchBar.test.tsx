import { beforeAll, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { Provider, useSelector } from 'react-redux';

// SearchBar pulls in a lot of app state (manifest, dim-api, item filters,
// armory index). For this test we only care about the debounced
// onQueryChanged wiring, so stub the selectors and the autocompleter.
// The store imports are deferred to beforeAll so the media-queries mock
// below breaks the reducer/store import cycle before the reducer loads.
let SearchBarComponent: typeof import('./SearchBar').default;
let shell: typeof import('app/shell/reducer').shell;
let setSearchQuery: typeof import('app/shell/actions').setSearchQuery;
let createStore: typeof import('redux').createStore;
let combineReducers: typeof import('redux').combineReducers;
let querySelector: typeof import('app/shell/selectors').querySelector;
let searchQueryVersionSelector: typeof import('app/shell/selectors').searchQueryVersionSelector;

beforeAll(async () => {
  jest.unstable_mockModule('app/utils/media-queries', () => ({
    isPhonePortraitFromMediaQuery: () => true,
  }));
  jest.unstable_mockModule('app/shell/selectors', () => ({
    useIsPhonePortrait: () => true,
    querySelector: (state: { shell: { searchQuery: string } }) => state.shell.searchQuery,
    searchQueryVersionSelector: (state: { shell: { searchQueryVersion: number } }) =>
      state.shell.searchQueryVersion,
  }));
  ({ shell } = await import('app/shell/reducer'));
  ({ setSearchQuery } = await import('app/shell/actions'));
  ({ createStore, combineReducers } = await import('redux'));
  ({ querySelector, searchQueryVersionSelector } = await import('app/shell/selectors'));
  jest.unstable_mockModule('app/dim-api/selectors', () => ({
    languageSelector: () => 'en',
    recentSearchesSelector: () => () => [],
  }));
  jest.unstable_mockModule('app/manifest/selectors', () => ({
    d2ManifestSelector: () => undefined,
  }));
  jest.unstable_mockModule('app/search/items/item-search-filter', () => ({
    searchConfigSelector: () => undefined,
    validateQuerySelector: () => () => ({ valid: true, saveable: false }),
  }));
  jest.unstable_mockModule('app/search/loadouts/loadout-search-filter', () => ({
    loadoutSearchConfigSelector: () => undefined,
    validateLoadoutQuerySelector: () => () => ({ valid: true, saveable: false }),
  }));
  jest.unstable_mockModule('app/search/armory-search', () => ({
    buildArmoryIndex: () => undefined,
  }));
  jest.unstable_mockModule('app/search/autocomplete', () => ({
    SearchItemType: { Recent: 0, Saved: 1, Suggested: 2, Autocomplete: 3, Help: 4, ArmoryEntry: 5 },
    default: () => () => [],
  }));
  jest.unstable_mockModule('app/dim-api/basic-actions', () => ({
    saveSearch: () => ({ type: 'dim-api/SAVE_SEARCH' }),
    searchDeleted: () => ({ type: 'dim-api/DELETE_SEARCH' }),
    searchUsed: () => ({ type: 'dim-api/SEARCH_USED' }),
  }));
  jest.unstable_mockModule('app/store/thunk-dispatch', () => ({
    useThunkDispatch: () => (action: unknown) => action,
  }));
  jest.unstable_mockModule('app/utils/browsers', () => ({
    isiOSBrowser: () => false,
  }));
  jest.unstable_mockModule('app/utils/temp-container', () => ({
    Portal: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  }));
  jest.unstable_mockModule('app/dim-ui/useFixOverscrollBehavior', () => ({
    useFixOverscrollBehavior: () => undefined,
  }));
  jest.unstable_mockModule('app/dim-ui/BungieImage', () => ({
    default: () => null,
  }));
  jest.unstable_mockModule('app/dim-ui/KeyHelp', () => ({
    default: () => null,
  }));
  jest.unstable_mockModule('app/dim-ui/UserGuideLink', () => ({
    default: () => null,
  }));
  jest.unstable_mockModule('app/dim-ui/Loading', () => ({
    Loading: () => null,
  }));
  jest.unstable_mockModule('app/dim-ui/Sheet', () => ({
    default: () => null,
  }));
  jest.unstable_mockModule('app/armory/ArmorySheet', () => ({
    default: () => null,
  }));
  jest.unstable_mockModule('app/utils/chunk-load', () => ({
    lazyWithRetry: () => () => null,
  }));
  jest.unstable_mockModule('app/i18next-t', () => ({
    t: (key: string) => key,
  }));

  ({ default: SearchBarComponent } = await import('./SearchBar'));
});

function renderSearchBar(props: Partial<React.ComponentProps<typeof SearchBarComponent>> = {}) {
  const store = createStore(combineReducers({ shell }));
  const onQueryChanged = jest.fn();

  // Mirror SearchFilter: feed the live query/version from the store and
  // dispatch setSearchQuery(query, false) on debounced updates. The
  // onQueryChanged callback must be stable (SearchFilter uses useCallback),
  // otherwise the debounced instance is recreated on every render.
  function Harness() {
    const searchQuery = useSelector(querySelector);
    const searchQueryVersion = useSelector(searchQueryVersionSelector);
    const handleQueryChanged = React.useCallback((query: string) => {
      onQueryChanged(query);
      store.dispatch(setSearchQuery(query, false));
    }, []);
    return (
      <SearchBarComponent
        placeholder="Search"
        onQueryChanged={handleQueryChanged}
        searchQuery={searchQuery}
        searchQueryVersion={searchQueryVersion}
        {...props}
      />
    );
  }

  const utils = render(
    <Provider store={store}>
      <Harness />
    </Provider>,
  );
  return { ...utils, store, onQueryChanged };
}

describe('SearchBar debounced query', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('a pending debounced update is cancelled when the query is reset externally', () => {
    const { store, onQueryChanged } = renderSearchBar();

    // Type a query and let the debounce land it in the store.
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'is:weapon' } });
    act(() => {
      jest.advanceTimersByTime(600);
    });
    expect(onQueryChanged).toHaveBeenCalledWith('is:weapon');

    // Type more: a second debounced update is now pending.
    fireEvent.change(input, { target: { value: 'is:handcannon' } });
    expect(onQueryChanged).not.toHaveBeenCalledWith('is:handcannon');

    // Header's pathname effect resets the query on navigation. The reset
    // itself schedules a debounced update for '' (via setInputValue), so
    // the only call allowed after the delay is the reset value.
    act(() => {
      store.dispatch(setSearchQuery('', true));
    });

    // The stale debounced update must not fire the old query afterwards.
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(onQueryChanged).not.toHaveBeenCalledWith('is:handcannon');
    expect(onQueryChanged).toHaveBeenCalledWith('');
  });

  test('a version bump with the same value cancels a pending debounced update', () => {
    const { store, onQueryChanged } = renderSearchBar();

    // Type a query: the debounced update is scheduled but not yet fired.
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'is:weapon' } });
    expect(onQueryChanged).not.toHaveBeenCalled();

    // An external set of the same value bumps searchQueryVersion, but
    // setInputValue is a no-op (the input already shows it), so only the
    // cancel() in the version effect can stop the pending update.
    act(() => {
      store.dispatch(setSearchQuery('is:weapon', true));
    });

    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(onQueryChanged).not.toHaveBeenCalled();
  });

  test('typing still updates the query after the debounce delay', () => {
    const { onQueryChanged } = renderSearchBar();

    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'is:weapon' } });

    act(() => {
      jest.advanceTimersByTime(600);
    });
    expect(onQueryChanged).toHaveBeenCalledWith('is:weapon');
  });
});
