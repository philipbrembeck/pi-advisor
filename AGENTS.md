# AGENTS.md — pi-advisor

Pi and Oh-my-Pi extension providing an Executor/Advisor flow and optional Herdr integration.

## Stack

| Layer         | Tool                                   |
| ------------- | -------------------------------------- |
| Runtime       | Bun + TypeScript (ESM, strict)         |
| Extension API | `@earendil-works/pi-coding-agent`      |
| UI            | `@earendil-works/pi-tui`               |
| Tests         | `bun test`                             |
| Release       | GitHub Actions manages tags/publishing |

Use Bun 1.5.0 or newer. Format with `bun fmt` (`bun run format` / `bun run format:check`); lint with `bun run lint`.

## Rules

- Keep source files under roughly 300 lines where practical; split responsibilities into cohesive modules.
- Comment only when 100% needed; never more than one line.
- The `src/*.ts` facades (`config.ts`, `ui.ts`, `tools.ts`, `commands.ts`) are a frozen compatibility surface, pinned by name in `test/facade-exports.test.ts`.
- MUST read Pi extension docs before changing lifecycle hooks, tool blocking, messages, or renderers.
- Tool-action blocking and session blocking are different controls; never silently escalate one into the other.
- MUST verify runtime-flow and UI changes in the reloaded TUI, if suitable, also in omp; unit tests alone are insufficient.
- MUST document released user-facing behavior in README and CHANGELOG
- MUST preserve public and unknown `advisor.json` fields when saving.
- ALL commits MUST follow the Conventional Commits standard.
- MUST run all checks before reporting completion. MUST NOT push unless asked; MUST NOT create or push release tags — CI manages them from `package.json`.

## Load when needed

| What             | Where                                                                                                                         | When                                 |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Pi extension API | [Pi extension docs](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md)                  | Hooks, tools, UI, sessions, messages |
| Herdr protocol   | [project guide](docs/herdr.md), [`src/herdr.ts`](src/herdr.ts), and [upstream stable API](https://herdr.dev/docs/socket-api/) | Herdr state/reporting changes        |
| Release workflow | [`.github/workflows/publish.yml`](.github/workflows/publish.yml)                                                              | Versioning, publishing, tags         |
