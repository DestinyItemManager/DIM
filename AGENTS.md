# DIM agent instructions

DIM (Destiny Item Manager) is a React + Redux web app, written in TypeScript, for managing items in the game Destiny.

* Human setup (API keys, dev certs) and contribution policy are in [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md). Its PR rules apply to you too: keep each PR to one change, and put refactors and cleanups in their own PR.

## Before you open a PR

DIM's maintainers have AI tools too, and can make AI-written changes just as easily themselves. If you're working for someone who isn't a DIM maintainer, tell them this before writing a change they plan to send as a PR:

* **Suggest filing an issue instead of opening a PR.** PRs without a corresponding issue that a DIM contributor has accepted are likely to be closed.
* **An issue in the tracker isn't necessarily accepted.** Bug fixes are generally fine. Features need discussion, and a contributor has to accept them in the issue before anyone starts.
* **Don't work on issues tagged "Good First Issue".** They're meant for people learning how to contribute and work with the code, not for AI.

## Node version

The project's Node version is pinned in `.nvmrc`, and CI uses it. Your machine's default Node may be different, so before running pnpm or node commands, check that `node -v` matches `.nvmrc`. If it doesn't, run `nvm use` from the repo root (or `nvm install` if that version is missing). If each shell command starts a fresh shell, put `nvm use` in the same command, e.g. `nvm use >/dev/null && pnpm test`. Node no longer includes corepack, so install pnpm globally (`npm install -g pnpm`). Whatever version you install switches itself to the one pinned by `packageManager` in `package.json`.

## Commands

Use these pnpm scripts instead of running tsc, eslint, prettier or jest directly. Look in `package.json` for the rest.

* `pnpm install`: install dependencies (also updates git submodules)
* `pnpm start`: dev server at https://localhost:8080
* `pnpm typecheck`: TypeScript type checking
* `pnpm fix`: run ESLint, Prettier and Stylelint and fix what they can. Run it before you commit.
* `pnpm lint`: lint without fixing
* `pnpm test`: run all tests
  * `pnpm test -- path/to/file.test.ts` runs one file, and `pnpm test -- --testNamePattern="pattern"` runs matching tests
  * `pnpm test -- -u` updates snapshots, which you need to do after adding search filters
* `pnpm i18n`: regenerate `src/locale/en.json` after you change `config/i18n.json`
* `pnpm build:beta`: production build, to check that the code bundles

To run a standalone TypeScript file, use `node file.ts`. The pinned Node version runs TypeScript natively, and `tsx` is not installed.

## Layout

* `src/app/`: application code, in one folder per feature (`search/`, `loadout-builder/`, `inventory/` and so on). Pages are routed with react-router from `src/app/routes.ts`.
* `src/data/`: generated data from the separate d2-additional-info project. **Never edit it.**
* `src/locale/`: translations. Only `en.json` is generated here (by `pnpm i18n`); the other languages come from Crowdin. Never edit these by hand.
* `src/testing/`: test helpers and setup
* `config/`: build configuration (webpack/rspack, feature flags, `i18n.json`)
* `build/`: build and CI scripts
* `destiny-icons/`: git submodule with icon SVGs

## Code style

### TypeScript

* Plain TypeScript files (no JSX) are named in lowercase kebab-case with a `.ts` extension, e.g. `item-utils.ts`. They don't have a default export.
* Files with JSX are named in PascalCase with a `.tsx` extension. Put each component in its own file, named after the component, and make the component the module's default export.
* Declare functions with `function` rather than as `const` arrow functions.

### CSS

* Put all CSS in CSS modules. A component's module has the same name as the file that uses it, with a `.m.scss` extension (`ItemPopup.tsx` uses `ItemPopup.m.scss`). Import its classes as `styles` and use them in JSX.
* Don't use inline styles or string class names. Use only CSS module classes.
* Use `clsx` to combine class names or include them conditionally.

### Localization

* All text shown to users goes through the `t()` function.
* Add new strings only to `config/i18n.json`. Then run `pnpm i18n` and commit the updated `src/locale/en.json`.

## Testing

* Write unit tests as tables: define a list of inputs and expected outputs, and loop over it to create the tests.
* Only write tests that mean something. Test behavior users can see, not internals, and mock only the outer edges (HTTP calls to the Bungie and DIM APIs). Simple sorting or grouping, and code that just loops over something already tested, doesn't need its own tests.
* Don't render components in tests. When logic worth testing lives in a `.tsx` component, move the part that doesn't depend on display into a `.ts` module and test that. Do the move as its own step with no behavior change, then add the tests.
* The test profile and vendors in `src/testing/data/` (loaded with `getTestProfile()`, `getTestStores()` and the other helpers in `src/testing/test-utils.ts`) are real account data, refreshed from time to time by `pnpm update-test-data`. Use them for checks that should hold for any data, like "doesn't crash" or "every socket has plug options". When a test expects specific results, such as which items a search matches, build the items or inputs for it in the test, so a data refresh doesn't break it.
* Tests for the search feature that run queries against the test profile are slow. Add a case there only for a filter bug that can't be reproduced without running a search on real items. Anything about lexing, parsing, quoting, canonicalizing or validating queries goes in `src/app/search/query-parser.test.ts` or `src/app/search/search-config.test.ts`.

## Changelog

The release notes in `docs/CHANGELOG.md` are generated from your PR, so **do not edit `docs/CHANGELOG.md` yourself.**

When a PR merges to `master`, the `Update Changelog` workflow finds every line that starts with `Changelog:` and adds each one as a bullet under `## Next`. It reads:

1. **The PR description.** This is where entries belong. If it has any `Changelog:` lines, they are used and the commit message is ignored.
2. **The commit message**, only when the commit has no PR or the PR description has no entries (for example, a commit pushed straight to `master`).

Rules:

* Put each entry on its own line, starting with `Changelog:`. One PR can have several entries. Any line that starts with `Changelog:` is picked up, even inside a code block, so don't start other lines with it.
* Write for DIM users, not developers. Say what changed for them, in one sentence that ends with a period. Leave out code names, PR numbers and implementation details.
* Follow the style of the existing entries: "Fixed an issue where…" or "Fixed …" for bug fixes, and "Added …" or "X now …" for features.
* Put search syntax and other literal text in backticks, e.g. `` `is:shotgun` ``. Outside backticks, `<` is escaped, so don't try to write HTML.
* Changes users won't notice (refactors, tests, tooling, dependency bumps) get no entry. Leave the line out.

Example PR description:

```
Fixes the vendors page throwing before its stores loaded when opened without a characterId.

Changelog: Fixed vendor pages showing an error when opened directly from a link or bookmark.
```
