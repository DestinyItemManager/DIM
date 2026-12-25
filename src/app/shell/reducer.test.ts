import store from 'app/store/store';
import { setSearchQuery, toggleSearchQueryComponent } from './actions';
import { shell, ShellAction, ShellState } from './reducer';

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
