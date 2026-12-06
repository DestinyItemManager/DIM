import { jest } from '@jest/globals';

const getAccessTokenFromCode = jest
  .fn<typeof import('./app/bungie-api/oauth').getAccessTokenFromCode>()
  .mockResolvedValue({
    accessToken: { name: 'access', value: 'test-token', expires: 3600, inception: 0 },
    bungieMembershipId: 'test-member',
  });
jest.unstable_mockModule('./app/bungie-api/oauth', () => ({ getAccessTokenFromCode }));
jest.unstable_mockModule('./app/utils/sentry', () => ({ reportException: jest.fn() }));

beforeEach(() => {
  jest.resetModules(); // The return page runs its handler on import.
  getAccessTokenFromCode.mockClear();
  localStorage.clear();
  document.body.innerHTML = `
    <div id="loading"></div><div id="error-display"></div>
    <span id="error-message"></span><span id="user-agent"></span>`;
});

async function returnFromBungie(storedState: string | null, returnedState: string | null) {
  const params = new URLSearchParams({ code: 'test-code' });
  if (returnedState !== null) {
    params.set('state', returnedState);
  }
  if (storedState !== null) {
    localStorage.setItem('authorizationState', storedState);
  }
  window.history.replaceState(null, '', `?${params}`);
  await import('./authReturn');
}

test('exchanges the code when the returned state matches the stored state', async () => {
  localStorage.setItem('returnPath', '#done');
  await returnFromBungie('test-state', 'test-state');

  expect(getAccessTokenFromCode).toHaveBeenCalledTimes(1);
  expect(getAccessTokenFromCode).toHaveBeenCalledWith('test-code');
});

test.each([
  ['both states are missing', null, null],
  ['the stored state is missing', null, 'test-state'],
  ['the returned state is missing', 'test-state', null],
  ['the states differ', 'test-state', 'other-state'],
])('skips the code exchange when %s', async (_description, storedState, returnedState) => {
  await returnFromBungie(storedState, returnedState);

  expect(getAccessTokenFromCode).not.toHaveBeenCalled();
  expect(document.getElementById('error-message')?.textContent).toMatch(/state/i);
});
