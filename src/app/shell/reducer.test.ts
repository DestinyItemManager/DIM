import store from 'app/store/store';
import { setSearchQuery, toggleSearchQueryComponent, toggleSearchResults } from './actions';
import { shell, ShellAction, ShellState } from './reducer';
import { searchResultsOpenSelector } from './selectors';

describe('searchResultsOpen', () => {
  const cases: [
    description: string,
    initial: Pick<ShellState, 'isPhonePortrait' | 'searchQuery' | 'searchResultsOpen'>,
    action: ShellAction,
    expectedOpen: boolean,
  ][] = [
    [
      'starting a search on mobile opens results',
      { isPhonePortrait: true, searchQuery: '', searchResultsOpen: false },
      setSearchQuery('is:weapon'),
      true,
    ],
    [
      'starting a search on desktop does not open results',
      { isPhonePortrait: false, searchQuery: '', searchResultsOpen: false },
      setSearchQuery('is:weapon'),
      false,
    ],
    [
      'editing a search on mobile does not reopen dismissed results',
      { isPhonePortrait: true, searchQuery: 'is:weapon', searchResultsOpen: false },
      setSearchQuery('is:weapon is:kinetic'),
      false,
    ],
    [
      'editing a search on mobile keeps results open',
      { isPhonePortrait: true, searchQuery: 'is:weapon', searchResultsOpen: true },
      setSearchQuery('is:weapon is:kinetic'),
      true,
    ],
    [
      'editing a search on desktop keeps results open',
      { isPhonePortrait: false, searchQuery: 'is:weapon', searchResultsOpen: true },
      setSearchQuery('is:weapon is:kinetic'),
      true,
    ],
    // https://github.com/DestinyItemManager/DIM/issues/9275
    [
      'clearing the search on mobile closes results',
      { isPhonePortrait: true, searchQuery: 'is:weapon', searchResultsOpen: true },
      setSearchQuery(''),
      false,
    ],
    [
      'clearing the search on desktop closes results',
      { isPhonePortrait: false, searchQuery: 'is:weapon', searchResultsOpen: true },
      setSearchQuery(''),
      false,
    ],
    [
      'toggling off the last search term closes results',
      { isPhonePortrait: false, searchQuery: 'is:weapon', searchResultsOpen: true },
      toggleSearchQueryComponent('is:weapon'),
      false,
    ],
    [
      'toggling off one of several search terms keeps results open',
      { isPhonePortrait: false, searchQuery: 'is:weapon is:kinetic', searchResultsOpen: true },
      toggleSearchQueryComponent('is:kinetic'),
      true,
    ],
  ];

  test.each(cases)('%s', (_description, initial, action, expectedOpen) => {
    const state = shell({ ...store.getState().shell, ...initial }, action);
    expect(state.searchResultsOpen).toBe(expectedOpen);
  });
});

describe('search results visibility over a sequence of actions', () => {
  const cases: [
    description: string,
    isPhonePortrait: boolean,
    steps: [action: ShellAction, expectedVisible: boolean][],
  ][] = [
    [
      'mobile: dismissed results stay closed until a new search is started',
      true,
      [
        [setSearchQuery('is:weapon', false), true],
        [toggleSearchResults(false), false],
        [setSearchQuery('is:weapon is:kinetic', false), false],
        [setSearchQuery(''), false],
        [setSearchQuery('is:armor', false), true],
      ],
    ],
    [
      'desktop: results only open when asked for, and clearing the search resets that',
      false,
      [
        [setSearchQuery('is:weapon', false), false],
        [toggleSearchResults(), true],
        [setSearchQuery(''), false],
        [setSearchQuery('is:armor', false), false],
      ],
    ],
    [
      'desktop: opening results before the debounced query arrives waits for the query',
      false,
      [
        [toggleSearchResults(), false],
        [setSearchQuery('is:weapon', false), true],
      ],
    ],
    [
      'desktop: toggling off the last search term does not leave results open for the next search',
      false,
      [
        [setSearchQuery('is:weapon', false), false],
        [toggleSearchResults(), true],
        [toggleSearchQueryComponent('is:weapon'), false],
        [toggleSearchQueryComponent('is:armor'), false],
      ],
    ],
  ];

  test.each(cases)('%s', (_description, isPhonePortrait, steps) => {
    const rootState = store.getState();
    let state: ShellState = { ...rootState.shell, isPhonePortrait };
    const visible = steps.map(([action]) => {
      state = shell(state, action);
      return searchResultsOpenSelector({ ...rootState, shell: state });
    });
    expect(visible).toEqual(steps.map(([, expectedVisible]) => expectedVisible));
  });
});
