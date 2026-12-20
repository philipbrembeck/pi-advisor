# Harness integration smoke tests

Installs real harnesses into isolated temporary environments, installs the packaged `pi-advisor-flow` tarball through each harness's native package mechanism, and verifies the extension inside the actual host runtime with a deterministic mock provider.

## Run

```bash
node test/harnesses/run-smoke.mjs                       # all hosts
node test/harnesses/run-smoke.mjs --host pi,feynman     # selected hosts
node test/harnesses/run-smoke.mjs --scenario consult    # one scenario
node test/harnesses/run-smoke.mjs --keep                # keep the temp environment
node test/harnesses/run-smoke.mjs --json                # machine-readable report
```

Each run:

1. `npm pack`s the repository (runs the release `prepack` build) and extracts the tarball.
2. Installs the pinned harness into an isolated prefix.
3. Writes `models.json` (OpenAI-compatible mock provider on 127.0.0.1) and an `advisor.json` into the harness's own agent directory.
4. Installs the package via the harness's native mechanism (`pi install` / `my-pi install` / `mu install` / `pi install` with the Feynman agent dir).
5. Runs headless one-shot sessions through the actual harness binary.
6. Cleans up temporary directories and background processes.

`HOME` and all `*_KEY`/`*_TOKEN`/`*_SECRET`/`API_*` variables are isolated or scrubbed; no live credentials are used. Hosts run against published, pinned npm versions.

## Scenarios

- `consult` — the executor model calls `ask_advisor`; asserts tool registration (`ask_advisor`, `record_advisor_outcome`, `advisor_config`), advisor model resolution and streaming through the host registry, structured decision output, and a clean final answer.
- `gate` — the executor repeats a `bash` call; asserts the enforced loop gate consults the advisor and blocks the repeated tool action (`revise`), while the first call executed.

## Statuses

| Status           | Meaning                                                                            |
| ---------------- | ---------------------------------------------------------------------------------- |
| `passed`         | All scenario assertions passed.                                                    |
| `install-failed` | Harness or package installation failed.                                            |
| `load-failed`    | Session ran but advisor tools were not registered.                                 |
| `runtime-failed` | Session ran but scenario assertions failed.                                        |
| `skipped`        | Host is documented as not deterministically testable; `detail` carries the reason. |

## Hosts

Pinned versions and host-specific environment handling live in `lib/hosts.mjs`. Hosts needing extra care:

- **feynman** — resolves its agent dir from `HOME` (`~/.feynman/agent`); the suite installs via the bundled `pi` binary with `PI_CODING_AGENT_DIR` pointing there.
- **my-pi** — process stays alive after `agent_settled` (an inline extension holds the event loop); the runner kills it after a settle grace period.
- **mu** — runs with `MU_PERMISSIONS=full` because mu's permission layer gates extension tool calls in judge mode; see `docs/compatibility-matrix.md`.
- **dsh** — skipped: pi2dsh preview pins and headless Cordis execution are not deterministic; see `docs/known-upstream-blockers.md`.

## Bun integration

`smoke.test.ts` wraps the orchestrator for `bun test`. It is skipped unless `PI_ADVISOR_SMOKE_HOSTS` is set, so ordinary test runs never provision harnesses:

```bash
PI_ADVISOR_SMOKE_HOSTS=pi,feynman,my-pi,mu bun test test/harnesses/smoke.test.ts
```
