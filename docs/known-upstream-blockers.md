# Known upstream blockers

Compatibility gaps that require changes in an upstream harness or bridge, with minimal reproductions suitable for upstream issues. Each item names the exact missing capability; nothing here is worked around inside pi-advisor-flow, because the required surface is host-owned.

## GSD Pi: missing `@earendil-works/*` import aliases

**Verdict:** blocked at load.

GSD Pi 1.23.0 vendors upstream Pi 1.10.0 as `@gsd/pi-coding-agent@1.0.2` and uses the vendored Pi `ExtensionRunner` (`packages/gsd-agent-core/src/session/agent-session-extensions.ts` imports `@gsd/pi-coding-agent/core/extensions/index.js`). The full Pi 1.10.0 ExtensionAPI is present.

The extension loader maps these specifiers in `packages/pi-coding-agent/src/core/extensions/virtual-modules.ts`:

- `@gsd/pi-coding-agent`, `@gsd/pi-ai`, `@gsd/pi-ai/compat`, `@gsd/pi-agent-core`, `@gsd/pi-tui`
- `typebox` **and** `@sinclair/typebox`

It does not map `@earendil-works/pi-coding-agent`, `@earendil-works/pi-ai`, or `@earendil-works/pi-tui`, so `pi-advisor-flow` (and any other Pi-ecosystem package importing the upstream names) fails at import resolution and never loads.

**Minimal reproduction:**

1. Create `~/.gsd/agent/extensions/import-probe/index.ts`:

   ```ts
   import { getAgentDir } from "@earendil-works/pi-coding-agent";

   export default function () {
     console.error("resolved:", getAgentDir());
   }
   ```

2. Run `gsd -e ~/.gsd/agent/extensions/import-probe`.
3. Observed: the extension fails to load with a module-not-found error for `@earendil-works/pi-coding-agent`.
4. Expected: the import resolves to the vendored runtime, as `@gsd/pi-coding-agent` does.

**Required fix (upstream):** add `@earendil-works/pi-coding-agent`, `@earendil-works/pi-ai`, `@earendil-works/pi-ai/compat`, and `@earendil-works/pi-tui` to `VIRTUAL_MODULES` (and the compiled-binary fallback map in `loader.ts`), pointing at the same bundled modules as their `@gsd/*` counterparts. The existing dual mapping of `typebox`/`@sinclair/typebox` is the established pattern.

**Secondary gap:** GSD's own discovery (`extension-registry.ts`, `extension-manifest.json`) does not read the `pi.extensions` manifest key, and `feynman packages install`-style npm package installation is not exposed for community packages; loading is directory-based (`~/.gsd/agent/extensions/`, `.gsd/extensions/`, `gsd -e`). A vendored-copy install of a Pi package therefore requires manual placement.

**Caveat even after the alias fix:** `tool_call` blocking applies to the native engine only ("External engines may pre-execute tools and skip this hook" — `docs/extension-sdk/api-reference.md`). Enforced Advisor gates are not guaranteed on external engines; this must stay documented.

## DeepSeek Harness: pi2dsh preview pins and event gaps

**Verdict:** partial via pi2dsh preview only; not deterministically testable.

- pi2dsh stable `0.27.1` bridges Pi **0.84.1**, which does not satisfy pi-advisor-flow's `@earendil-works/pi-coding-agent ^1.0.0` peer range. Only `0.28.0-next.1` (Pi 1.4.0 ABI) qualifies.
- `pi2dsh@0.28.0-next.1` declares DeepSeek Harness **0.2.2-alpha.3**; the current DSH release line is 0.3.0-rc.4. No pi2dsh release supports current DSH.
- pi2dsh's compatibility notes mark `input` and `session_tree` as `OBSERVED_NEVER_FIRES` (`src/compatibility.ts`): follow-up clearing and session-tree reactivation never run.
- `registerMessageRenderer`/`registerEntryRenderer` are accepted but never invoked ("DSH owns presentation"), so advisor result rendering is invisible.
- Custom entries persist to a sidecar store, not the DSH session log.
- `docs/pi-abi-coverage.md` marks the Pi 1.4 migration as not certified complete (virtual models, editable transcript, codemode/loadout unmapped).

**Minimal reproduction (when DSH 0.2.2-alpha.3 is available):**

1. `npx @deepseek-ai/dsh@0.2.2-alpha.3` with `pi2dsh@0.28.0-next.1` and `pi-advisor-flow` added as plugins (`dsh plugin add pi2dsh@0.28.0-next.1`, `dsh plugin add pi-advisor-flow`).
2. Register an extension handler for `input` and one for `session_tree`.
3. Send user input and switch session branches.
4. Observed: neither handler fires.

**Required fixes (upstream):** pi2dsh release line for current DSH; dispatch `input`/`session_tree`; a renderer path or documented display contract for registered message renderers. None of these belong in pi-advisor-flow — the bridge owns the ABI.

## PI-Desktop: inert ExtensionAPI members

**Verdict:** experimental; loads, core gates can work, interactive features silently no-op.

PI-Desktop 0.25.1-beta.1 discovers packages via Pi-compatible rules (including the `pi.extensions` manifest key) and runs them in its own trusted-extension runner. The runner deliberately implements several ExtensionAPI members as inert no-ops that "never throw into extension code" (`packages/agent-runtime/src/extensions/runner.ts` `INERT_API_MEMBERS`):

- `sendMessage` — steering-based Advisor turn gates and follow-ups silently do nothing.
- `appendEntry` — advisor persistence entries are dropped.
- `registerMessageRenderer`, `registerEntryRenderer` — advisor result rendering is invisible.

`@earendil-works/pi-tui` is an inert stub, and `session_tree` is not in the event list. Because these members are present-but-inert, no registration-time capability check in pi-advisor-flow can detect the degradation — which is why PI-Desktop is documented as experimental rather than partially supported.

**Minimal reproduction:**

1. Place a Pi package containing this extension into PI-Desktop's trusted extensions directory:

   ```ts
   import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

   export default function (pi: ExtensionAPI) {
     pi.on("session_start", () => {
       pi.sendMessage(
         { content: "probe", display: true },
         { deliverAs: "steer" }
       );
     });
   }
   ```

2. Start a session.
3. Observed: no error, no steering effect, no diagnostics surfaced to the user.
4. Expected: either a working steer or a reported unsupported capability.

**Required fixes (upstream):** implement `sendMessage`/`appendEntry`/renderers or expose an explicit capability flag extensions can read at registration time.

## MiniMax Code, Flue, OpenClaw: no Pi extension runtime

**Verdict:** unsupported; documented rather than bridged.

- **MiniMax Code** (`@minimax-ai/code` 0.8.5): vendors Pi 0.79.1 as libraries only; its `@mavis/agent-runtime` SPI has different events and no `registerCommand`/renderers/`sendMessage`/`modelRegistry`; Plugin V1 is data-only. The vendored Pi extension loader is dead code. It also ships a built-in `/advisor` that overlaps Advisor Flow's role. Supporting it means wiring the vendored extension runner into the mcode host — a host-side project.
- **Flue** (3.0.0-beta.4): own harness on pi-ai/pi-durable libraries; no extension runtime or discovery. Support would require embedding pi-coding-agent as the session host, contradicting Flue's architecture.
- **OpenClaw** (2026.12.15): own plugin SDK and hooks; `@earendil-works/pi-tui@1.4.0` is used only for terminal UI components. Ships its own `advisor` and `autoreview` extensions. Support would require a Pi-host plugin embedding the full ExtensionAPI.
