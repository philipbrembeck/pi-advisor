# Harness compatibility matrix

Observed runtime and source evidence for every target harness, gathered before implementation (2026-12). Tiers:

- **Full** — installs through the host's native package mechanism, loads unchanged, all features work. No adapter code. Verified by the runtime smoke suite (`test/harnesses/run-smoke.mjs`).
- **Partial** — loads, but specific capabilities are missing, inert, or event contracts differ. Works only with documented degradations.
- **Blocked at load** — the host cannot resolve the package's imports at all; nothing runs without an upstream fix.
- **Unsupported** — the host does not expose a Pi extension runtime. What would be required is documented.

`pi-advisor-flow` peer requirement: `@earendil-works/pi-coding-agent ^1.0.0` plus the extension API surface used today (`registerTool`, `registerCommand`, `registerMessageRenderer`, `registerEntryRenderer`, events `session_start` / `session_shutdown` / `before_agent_start` / `agent_settled` / `input` / `model_select` / `session_tree` / `tool_call` / `tool_result`, `sendMessage` with `deliverAs: "steer"`, `appendEntry`, `get/setActiveTools`, `setModel`, `setThinkingLevel`, `getSettings`, `events`, `ctx.modelRegistry.find/streamSimple/getApiKeyAndHeaders`, `stream` from `pi-ai/compat`, `@earendil-works/pi-tui` components).

## Summary

| Harness           | Release tested                                                              | Pi runtime                                                                      | Install mechanism                                      | Tier                                 |
| ----------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------ |
| Pi (native)       | 1.10.0                                                                      | real                                                                            | `pi install npm:pi-advisor-flow`                       | Full (existing)                      |
| Oh My Pi (native) | current                                                                     | real (re-export)                                                                | OMP package install                                    | Full (existing)                      |
| Feynman           | 0.5.85                                                                      | stock Pi CLI child, `PI_CODING_AGENT_DIR=~/.feynman/agent`                      | `pi install` with Feynman agent dir                    | Full (smoke-verified)                |
| my-pi             | 0.10.2                                                                      | real Pi loader (`main()` + inline extensions), Pi 1.8.0 published / 1.10.0 HEAD | `my-pi install npm:pi-advisor-flow`                    | Full (smoke-verified)                |
| mu                | mu-agent 0.3.16 (kyrn launcher, vendored Pi 1.10.0, original package names) | vendored, `piConfig {name: mu, configDir: .mu}`                                 | `mu install npm:pi-advisor-flow`                       | Full (smoke-verified)                |
| DeepSeek Harness  | 0.2.2-alpha.3 + pi2dsh@0.28.0-next.1                                        | Pi 1.4.0 ABI via pi2dsh bridge                                                  | `dsh plugin add pi-advisor-flow`                       | Partial                              |
| GSD Pi            | 1.23.0                                                                      | vendored Pi 1.10.0 renamed `@gsd/*`                                             | `~/.gsd/agent/extensions/` + `extension-manifest.json` | Blocked at load (upstream alias gap) |
| PI-Desktop        | 0.25.1-beta.1                                                               | pi packages as libraries + own trusted-extension runner                         | own plugin discovery (reads `pi.extensions`)           | Partial (inert API members)          |
| MiniMax Code      | 0.8.5 (`@minimax-ai/code`)                                                  | vendored Pi 0.79.1, library use only                                            | own plugin V1 (data-only)                              | Unsupported                          |
| Flue              | 3.0.0-beta.4                                                                | pi-ai/pi-durable libraries only                                                 | none                                                   | Unsupported                          |
| OpenClaw          | 2026.12.15                                                                  | pi-tui 1.4.0 (UI components only)                                               | own plugin SDK + ClawHub                               | Unsupported                          |

Smoke-verified means: the packaged npm tarball installed through the host's native mechanism; `ask_advisor`, `record_advisor_outcome`, and `advisor_config` registered; a deterministic executor consultation streamed through the host's model registry and returned the structured decision; and the enforced loop gate blocked a repeated tool action after an advisor `revise` verdict. See `test/harnesses/README.md` for scenario details.

## Full detail

### Feynman — Full

- `@companion-ai/feynman@0.5.85` (npm). Peers: `@earendil-works/pi-coding-agent@1.10.0`, `pi-ai@1.10.0`, `pi-agent-core@1.10.0`, `pi-tui@*` (repo `package.json`; verified via `npm view`).
- Architecture: `bin/feynman.js` resolves the real Pi CLI from its dependencies and spawns it as a child process with `PI_CODING_AGENT_DIR=~/.feynman/agent` (`src/pi/runtime.ts` `buildPiEnv`). Extension loading, model registry, auth, codemode, session events are stock Pi 1.10.0.
- Install: `feynman packages install` only accepts curated presets; third-party packages install via `PI_CODING_AGENT_DIR="$HOME/.feynman/agent" pi install npm:pi-advisor-flow` (Feynman's package management is Pi's own — `src/pi/packages.ts`: "Package installs and updates go through Pi's own package manager so they land in `<agentDir>/npm` exactly as `pi install` / `pi update` would"). Smoke-verified on 0.5.85.
- Config directory: `~/.feynman/agent` (host-provided via env; `getAgentDir()` resolves it — `advisor.json` lands correctly).
- Conflicts: research subagents (researcher/verifier/reviewer/writer via `pi-subagents`) coexist; no host advisor/gate. Verifier/reviewer are roles, not interception gates.
- Note: requires Node >= 22.22; `npm install -g` needs `--legacy-peer-deps=false` so Pi peers install.

### my-pi — Full

- `my-pi@0.10.2` (npm, `repository.directory` confirms it is `packages/my-pi` of spences10/my-pi).
- Architecture: launcher wrapper — `packages/my-pi/src/index.ts` imports `{ main, InlineExtension }` from `@earendil-works/pi-coding-agent`, adds ~25 inline `@spences10/pi-*` extensions, and calls `main()`. Published 0.10.2 runs Pi **1.8.0**; repo HEAD catalog pins Pi 1.10.0. Both satisfy the `^1.0.0` peer range and expose the full required surface (verified against 1.8.0 and 1.10.0 type declarations).
- Install: `my-pi install npm:pi-advisor-flow` — subcommands `install/remove/update/list` pass through to Pi's `handlePackageCommand`. Discovery: `cwd/.pi/extensions/`, `~/.pi/agent/extensions/`, settings.json `packages`, `pi` manifest. Smoke-verified on 0.10.2 (one host quirk: the process stays alive after the one-shot run completes — an inline extension holds the event loop; the suite kills it after `agent_settled`).
- Config directory: the real `~/.pi/agent`.
- Conflicts: none (no bundled advisor/reviewer engine; optional `pi-harness` assessments are advisory planning tools, switchable off).

### mu — Full

- Repo qybaihe/mu; the `kyrn/bin/mu.mjs` launcher ships on npm as **`mu-agent@0.3.16`** (`npm view mu-agent repository` confirms qybaihe/mu; the npm name `mu` belongs to an unrelated message router) and vendors **Pi 1.10.0 with original package names intact** (`packages/coding-agent/package.json` is literally `@earendil-works/pi-coding-agent@1.10.0`), with `piConfig {name: "mu", configDir: ".mu"}`. "No upstream file is edited."
- The launcher sets mu's home to `~/.mu/agent` (agent dir resolution via `MU_AGENT_DIR`/app name), points `PI_PACKAGE_DIR` at `~/.mu/app`, and passes `install|remove|update|list|config` package commands to Pi's own manager. Smoke-verified on mu-agent 0.3.16.
- Import compatibility: extension imports of `@earendil-works/pi-coding-agent` resolve to the vendored copy — the standard virtual-module mapping works because the package name is unchanged.
- Config directory: `~/.mu/agent` (host-provided; `advisor.json` lands there).
- Conflicts: the judgment layer (`kyrn-judge`) provides optional `tool.admission` gating and a permission layer whose default judge mode asks for user permission on extension tool calls (in headless runs the call is refused when nobody answers). Both coexist technically; grant permission interactively, run `mu judge` tiers off, or set `MU_PERMISSIONS=full` for full access. Documented as a coexistence note, not a blocker. `mu ledger`/judges are observation-oriented (verdicts), Advisor Flow is policy-oriented (enforced gates). The smoke suite runs mu with `MU_PERMISSIONS=full`.

### DeepSeek Harness — Partial (via pi2dsh, preview line only)

- DSH (`@deepseek-ai/dsh-root`, cloned main = 0.3.0-rc.4): Cordis "everything-is-a-plugin" architecture. **pi2dsh releases target older DSH**: `pi2dsh@0.28.0-next.1` declares DSH 0.2.2-alpha.3; no pi2dsh release supports DSH 0.3.0-rc.4 yet. Smoke tests must pin DSH 0.2.2-alpha.3.
- pi2dsh stable `0.27.1` bridges Pi **0.84.1** — does not satisfy `pi-advisor-flow`'s `^1.0.0` peer range. Only the preview line (`0.28.0-next.1`, Pi 1.4.0 ABI) is usable.
- Bridge implementation (`weijiafu14/pi2dsh`): `src/compat/pi-coding-agent.ts` (vendored Pi + headless re-implementations), `src/runtime.ts` (extension host, Jiti aliases redirect `@earendil-works/pi-coding-agent` → bridge shims).
- Works: `pi` manifest discovery (`pi.extensions`), registerTool/registerCommand, `tool_call` blocking (`{block:true, reason}` → DSH `deny`), session termination, `sendMessage` steer, model registry (`find`, `streamSimple`, `getApiKeyAndHeaders`, `stream` from `pi-ai/compat` through DSH llm route with real DSH credentials), `setModel`, `setThinkingLevel`, events bus, `get/setActiveTools`.
- Degrades: `input` and `session_tree` events are `OBSERVED_NEVER_FIRES` (compatibility.ts) — follow-up clearing and session-tree reactivation never run; `registerMessageRenderer`/`registerEntryRenderer` accepted but never invoked (advisor result rendering invisible); custom entries live in a sidecar, not the DSH session log; `getContextUsage` returns undefined; TUI components headless.
- Install: `dsh plugin add pi2dsh@next`, then `dsh plugin add pi-advisor-flow` (engine identifies Pi packages via `pi` manifest). Agent dir: `$DSH_HOME/pi2dsh/agent`.
- No adapter code belongs in pi-advisor-flow; the required work is capability documentation and ensuring nothing crashes when the above events never fire.
- Live evidence: `dsh-x` release 0.28.0-next.1 runs 13 community Pi extension examples incl. subagents.

### GSD Pi — Blocked at load (import-alias gap, upstream-able)

- `@opengsd/gsd-pi@1.23.0` (npm). Vendors upstream **Pi 1.10.0** wholesale as `@gsd/pi-coding-agent@1.0.2` (CHANGELOG: `## [1.10.0] - 2026-12-11`), plus `@gsd/pi-ai`, `@gsd/pi-tui`, `@gsd/pi-agent-core`, with `piConfig {name: "gsd", configDir: ".gsd"}`.
- Uses the vendored Pi `ExtensionRunner` directly (`packages/gsd-agent-core/src/session/agent-session-extensions.ts` imports `@gsd/pi-coding-agent/core/extensions/index.js`). The full Pi 1.10.0 ExtensionAPI is present, incl. `session_tree`, `agent_settled`, `streamSimple`, `sendMessage` steer.
- **Gap**: the jiti virtual-module map (`packages/pi-coding-agent/src/core/extensions/virtual-modules.ts`) maps `@gsd/*`, `typebox`, AND `@sinclair/typebox` — but not `@earendil-works/pi-coding-agent`, `@earendil-works/pi-ai`, `@earendil-works/pi-tui`. pi-advisor-flow's imports fail to resolve. Upstream fix is 3–4 alias lines following their existing dual-mapping pattern; minimal reproduction documented in `docs/known-upstream-blockers.md`.
- Install: community-tier extensions from `~/.gsd/agent/extensions/` or `.gsd/extensions/`, `extension-manifest.json` (Pi's `pi.extensions` manifest key is not consumed by GSD's own discovery; `gsd -e <path>` loads directly).
- Caveat: `tool_call` blocking applies to the native engine only — "External engines may pre-execute tools and skip this hook" (extension SDK api-reference). Enforced advisor gates are not guaranteed on external engines; must be documented.

### PI-Desktop — Partial (inert API members)

- `vastsa/PI-Desktop` 0.25.1-beta.1 (GitHub releases; npm `pi-desktop@1.0.0` is an unrelated package). Electron desktop workspace. `packages/agent-runtime` depends on pi-agent-core/pi-ai/pi-codemode/pi-coding-agent 1.10.0 as **libraries**, with its own trusted-extension runner.
- Discovery mirrors Pi's rules including the `package.json` `pi.extensions` field — a packaged pi-advisor-flow is discoverable.
- Runner supports: registerTool, registerCommand, most Pi events (incl. `tool_call` result-blocking, `before_agent_start`, `agent_settled`, `model_select`, compaction events), `get/setActiveTools`, `setModel`, `getSettings`, modelRegistry (bridge-provided).
- **Inert (silently no-op, by design "never throws into extension code")**: `sendMessage`, `appendEntry`, `registerMessageRenderer`, `registerEntryRenderer`, plus the whole `@earendil-works/pi-tui` module (inert stub). `session_tree` is not in the event list.
- Consequences: steering-based turn gate, follow-ups, rendered advisor results, entry persistence, and all TUI dialogs are non-functional; the `ask_advisor` tool and enforced `tool_call` gates can work. Because inert members are undetectable at registration time, PI-Desktop is documented as experimental rather than silently degraded.
- Config directory: host-specific; `getAgentDir()` depends on the vendored runtime's resolution inside the Electron sidecar — unverified; smoke test reports it.

### MiniMax Code — Unsupported

- `MiniMax-AI/minimax-code` 0.8.5, distributed as `@minimax-ai/code` (npm `minimax-code` is E404/not this project).
- Vendored Pi **0.79.1** (`third_party/pi-mono`, imported 2026-06-16) used strictly as libraries (tool/util subpaths). Zero imports of Pi's extension loader; the vendored loader is dead code. Its own `@mavis/agent-runtime` SPI has different events and no `registerCommand`/renderers/`sendMessage`/`modelRegistry`; Plugin V1 is data-only (no JS).
- Also: built-in `/advisor` feature conflicts semantically with Advisor Flow.
- To support: wire the vendored Pi extension runner into the mcode session host, add extension discovery, and expose the full ExtensionAPI. All components exist in their vendored copy, but the host glue does not. Not pursued.

### Flue — Unsupported

- `withastro/flue` 3.0.0-beta.4. Code-first TypeScript agent harness framework (agents as TS functions with hooks) on pi-ai/pi-durable/pi-schema/chord 1.10.0 libraries. No `pi-coding-agent`, no extension runtime, no discovery. Headless `flue run` exists.
- To support: embed `@earendil-works/pi-coding-agent` as the session host — i.e., become a Pi distribution, contradicting Flue's architecture. Not pursued.

### OpenClaw — Unsupported

- `openclaw/openclaw` 2026.12.15 (npm `openclaw`). Multi-channel AI gateway; `@earendil-works/pi-tui@1.4.0` used only for terminal UI components (all imports under `src/tui/`). Own plugin SDK (197 bundled extensions, `openclaw.plugin.json`, ClawHub), own hooks/steering, own LLM layer.
- Conflicts: builtin `advisor` extension (periodic agent advisor) and `autoreview`.
- To support: a Pi-compat shim implementing the full ExtensionAPI against OpenClaw's plugin SDK inside a plugin — embedding a Pi host. Not pursued.

## Cross-cutting notes

- Host config directories resolve through the host's own `getAgentDir()`/`PI_CODING_AGENT_DIR`/`piConfig` — `advisor.json` follows the host automatically (verified for Feynman, mu, my-pi; GSD pending upstream aliases).
- Peer range `^1.0.0` excludes pi2dsh stable (Pi 0.84.1). DeepSeek support requires the preview line; documented.
- Codemode: available on Pi/OMP/Feynman/my-pi/mu (stock Pi feature). pi2dsh maps codemode as unmapped in its Pi 1.4 migration. PI-Desktop has its own `codemode` package. Verified per-host in smoke tests.
