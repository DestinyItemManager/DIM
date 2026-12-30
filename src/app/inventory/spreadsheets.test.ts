import { jest } from '@jest/globals';
import { DimThunkDispatch, RootState } from 'app/store/types';
import { setItemNote, setItemTagsBulk } from './actions';
import { importTagsNotesFromCsv } from './spreadsheets';

const account = { membershipId: '1234', destinyVersion: 2 };
const state = {
  accounts: {
    currentAccountMembershipId: account.membershipId,
    currentAccountDestinyVersion: account.destinyVersion,
    accounts: [account],
  },
  dimApi: { profiles: { '1234-d2': { tags: { '789': { id: '789', notes: 'old' } } } } },
} as unknown as RootState;
const header = 'Id,Hash,Tag,Notes\r\n';
const valid = `${header}123,456,keep,first`;

function importCsv(...contents: string[]) {
  const dispatch = jest.fn<DimThunkDispatch>();
  const files = contents.map((csv) => new File([csv], 'items.csv', { type: 'text/csv' }));
  const result = importTagsNotesFromCsv(files)(dispatch, () => state, undefined);
  return { dispatch, result };
}

test.each([
  ['a missing Notes cell', [`${valid}\r\n789,456,junk`]],
  ['a missing Tag cell', [`${valid}\r\n789,456`]],
  ['an empty item ID', [`${valid}\r\n,456,junk,second`]],
  ['an empty hash', [`${valid}\r\n789,,junk,second`]],
  ['a missing column in a second file', [valid, 'Id,Hash,Tag\r\n789,456,junk']],
])('rejects %s before applying any tags or notes', async (_description, files) => {
  const { dispatch, result } = importCsv(...files);
  await expect(result).rejects.toMatchObject({ code: 'Csv.WrongFields' });
  expect(dispatch).not.toHaveBeenCalled();
});

test('counts only nonempty rows and accepts explicit clears and quoted IDs', async () => {
  const { dispatch, result } = importCsv(
    `${header}"""6917529177247119179""",456,KEEP,"one, two"\r\n\r\n`,
    `${header}789,456,,\r\n`,
  );
  await expect(result).resolves.toBe(2);
  expect(dispatch).toHaveBeenCalledWith(
    setItemTagsBulk([
      { itemId: '6917529177247119179', tag: 'keep' },
      { itemId: '789', tag: undefined },
    ]),
  );
  expect(dispatch).toHaveBeenCalledWith(setItemNote({ itemId: '789', note: '' }));
  expect(dispatch).toHaveBeenCalledWith(
    setItemNote({ itemId: '6917529177247119179', note: 'one, two' }),
  );
});
