# Development

## Local setup

```bash
git clone git@github.com:philipbrembeck/pi-advisor.git
cd pi-advisor
bun install
bun run build
```

Use Bun 1.5.0 or newer; the repository's `preinstall` check rejects older versions unless lifecycle scripts are disabled. The check skips packed installs, so package consumers don't need Bun. `bun run typecheck` uses the `bun check` command.

Pi loads `dist/index.js`, which bundles internal modules so settings controls and persistence share the same runtime state. Run `bun run build` once after checkout, then reload Pi. The pre-commit hook rebuilds and stages the bundle after linting source changes; `prepack` also rebuilds it for npm packaging.

A rebuilt bundle is not always picked up by `/reload` in a running process: the in-process module cache can keep serving the previous `dist/index.js`. After rebuilding, verify the change is live (for example, check new tool-result fields) or fully restart Pi and continue the session with `pi -c`.

## Checks

Run the full project checks before opening a pull request:

```bash
bun run test
bun run typecheck
bun run check:boundaries
bun run lint
bun run package:check
bun audit --audit-level=high
git -c diff.stat=false diff --no-ext-diff --check --no-stat
```

`bun run format` formats the project with Bun's native formatter; `bun run format:check` verifies it. The pre-commit hook uses lint-staged to run Bun fmt and Bun lint on staged files while preserving partially staged changes.

Bun lint uses Ultracite's Oxlint presets and the local JavaScript plugin. The Oxlint package remains installed because those presets import its `defineConfig` helper; `@oxlint/plugins` supports the local rule. Bun 1.5 does not support Ultracite's JSDoc rules or `typescript/no-unsafe-class-instance-assignment`, so the config excludes them. Type-aware rules are not enabled, matching the previous lint command. Run `bun lint --no-script --doctor` to inspect coverage.

`bun test` covers the normal suite. Run `bun run test:bench` for the repository-only benchmark tests.

## Harness integration smoke tests

`test/harnesses/run-smoke.mjs` provisions real harnesses (Pi, Feynman, my-pi, mu) in isolated temporary environments, installs the packed npm tarball through each harness's native package mechanism, and verifies registration, consultation, and enforced gates against a deterministic mock provider. It needs network access for npm installs and takes a few minutes per host:

```bash
node test/harnesses/run-smoke.mjs --host pi,feynman
```

Details, scenarios, and status reporting live in [test/harnesses/README.md](../test/harnesses/README.md); per-harness evidence and tiers live in [compatibility-matrix.md](compatibility-matrix.md) and [known-upstream-blockers.md](known-upstream-blockers.md). CI runs the matrix in `.github/workflows/harness-smoke.yml`.

`src/tools/register-ask-advisor.ts` exceeds the usual ~300-line target because registration and the sequential screening, budget, one-shot handoff, streaming, and error cleanup path share one ordered execution boundary; splitting that boundary risks changing when a call becomes chargeable or consumes consent.

GitHub Actions manages release tags and publishing from `package.json`. Do not create release tags manually.
