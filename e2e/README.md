# End-to-end tests

These [Playwright](https://playwright.dev) tests drive the real DIM app in a browser, against a fake Bungie.net and DIM API.

```sh
pnpm exec playwright install chromium # first time only
pnpm test:e2e
```

This starts the dev server (or reuses your `pnpm start` server on port 8080). Use `pnpm test:e2e --ui` to watch and debug tests interactively.

## How it works

The app code has no test-only behavior. Instead, `fixtures.ts`:

- Seeds localStorage with fake API keys and auth tokens, so DIM skips the developer settings and login screens.
- Intercepts every request that leaves the dev server:
  - Bungie.net API calls get the saved responses in `src/testing/data` (the same profile the unit tests use).
  - DIM API calls get an empty profile.
  - Writes (item transfers, equips, tag updates, etc.) are recorded in `mockApi.writes`, so tests can assert on exactly what DIM sent.
  - Images are replaced with a blank PNG.
- Fails the test if DIM makes a request the mocks don't handle, so tests never touch the real network.
- Fails the test if the page throws an uncaught error or has an unhandled promise rejection.

`pages.spec.ts` visits every page and fails if any of it shows DIM's error panel. Add new pages there.

The Destiny manifest comes from `manifest-cache/`, the same cache the unit tests use (it is downloaded if missing). `global-setup.ts` splits it into one file per table (in `node_modules/.cache/e2e-manifest`) and serves those from a local HTTPS server, since the tables are too large to return through Playwright's `route.fulfill`.

Item tiles have `title="Name\nType"` and `id` set to the item instance ID, which makes them easy to select. Prefer role-based locators (`getByRole`) for everything else, since CSS module class names are not stable.

## Playwright version

`@playwright/test` is pinned to 1.66.0. The Chromium 161 build that comes with 1.66.1 crashes the page while DIM loads the manifest, and Chromium 160 doesn't. Check that the tests pass before upgrading.
