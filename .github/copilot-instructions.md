# DIM instructions

All of DIM's instructions for coding agents, including code style, testing and the changelog, are in [AGENTS.md](../AGENTS.md). Follow them. The key style rules are repeated here for code review:

- Plain `.ts` files are named in kebab-case and have no default export. Components go one per PascalCase `.tsx` file, as its default export.
- Declare functions with `function` rather than `const` arrow functions.
- Style components with CSS modules (`Component.m.scss`, imported as `styles`). No inline styles or string class names. Combine classes with `clsx`.
- Show users text only through `t()`. Add strings to `config/i18n.json` only, then run `pnpm i18n`.
- Never edit `docs/CHANGELOG.md` directly. Changelog entries are `Changelog: ...` lines in the PR description.
