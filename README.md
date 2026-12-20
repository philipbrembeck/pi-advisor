# [pi-advisor](https://github.com/philipbrembeck/pi-advisor)

<div align="center">

[![Watch the 40 second reel](https://raw.githubusercontent.com/philipbrembeck/pi-advisor/refs/heads/main/assets/reel-poster.png)](https://github.com/user-attachments/assets/ef18666e-05da-4fb7-a541-53494a28e2fb)

A second-opinion workflow for [Pi](https://github.com/earendil-works/pi) coding agents, inspired by ["Steering Black-Box LLMs with Advisor Models"](https://arxiv.org/abs/2510.02453) and Claude's [Advisor](https://code.claude.com/docs/en/advisor).

</div>

![Downloads](https://img.shields.io/npm/d18m/pi-advisor-flow?style=flat) ![NPM Version](https://img.shields.io/npm/v/pi-advisor-flow?style=flat) ![Pi Advisor Flow badge](https://img.shields.io/badge/advisor%20flow-fff?logo=pi&logoColor=000) [![omp status](https://omppackages.com/badge/pi-advisor-flow.svg)](https://omppackages.com/packages/pi-advisor-flow)

Keep implementation on a fast **Executor** model and borrow a smarter **Advisor** model only for big decisions, stalled work, and final reviews. The Executor stays in charge; the Advisor flags risks, challenges assumptions, and suggests checks without taking over or running tools. [Why this helps →](https://philipbrembeck.com/writings/2026/07/only-as-much-intelligence-as-you-need)

**Works natively with [Pi](https://github.com/earendil-works/pi) & [Oh-my-Pi](https://github.com/can1357/oh-my-pi).** Also runs on Pi-based harnesses — see [Supported harnesses](#supported-harnesses). A [Claude Code fork](https://github.com/philipbrembeck/pi-advisor-claude) is also available.

## Features

- **On-demand & gated reviews** via `ask_advisor`, `/advisor-manual`, and configurable gates (pre-plan, repeated failures, completion).
- **Automatic loop detection** for repeated tool calls (`proceed`, `revise`, or `blocked`).
- **Model & reasoning controls:** Separate Executor/Advisor models (same-model skipped by default), `provider/model` whitelists, and one-retry fallback without burning a second budget slot.
- **Cached follow-ups** via `followUpTo` using a short-lived, redacted payload prefix.
- **Vision reviews** for PNG, JPEG, GIF, and WebP in selected context when the Advisor supports images.
- **Context & screening:** Optional classifier screening, searchable `/advisor-settings` (saves immediately), persistent/Simple modes, Herdr integration, and experimental **Advisor Scout** (Executor-curated history).

## Install

Requires Pi 1.0.0+ or OMP 19.0.0+.

```bash
pi install npm:pi-advisor-flow          # Stable
omp plugin install pi-advisor-flow      # Oh-my-Pi 19.0.0+
npm install pi-advisor-flow@dev         # Dev preview
```

Reload Pi after installing. Includes `/skill:pi-advisor-flow`. Ask the agent in chat to inspect or change settings (with confirmation).

## Supported harnesses

One npm package, installed through each harness's native mechanism. Verified by the integration smoke suite ([docs](docs/compatibility-matrix.md)):

| Harness              | Status                           | Install                                                                     |
| -------------------- | -------------------------------- | --------------------------------------------------------------------------- |
| Pi 1.10.0            | ✅ fully supported               | `pi install npm:pi-advisor-flow`                                            |
| Oh-my-Pi             | ✅ fully supported               | `omp plugin install pi-advisor-flow`                                        |
| Feynman 0.5.85       | ✅ fully supported               | `PI_CODING_AGENT_DIR="$HOME/.feynman/agent" pi install npm:pi-advisor-flow` |
| my-pi 0.10.2         | ✅ fully supported               | `my-pi install npm:pi-advisor-flow`                                         |
| mu (mu-agent 0.3.16) | ✅ fully supported¹              | `mu install npm:pi-advisor-flow`                                            |
| DeepSeek Harness     | ⚠️ experimental (pi2dsh preview) | `dsh plugin add pi2dsh@0.28.0-next.1` then `dsh plugin add pi-advisor-flow` |
| GSD Pi               | 🚧 blocked at load (upstream)    | —                                                                           |
| PI-Desktop           | ⚠️ experimental                  | manual placement                                                            |

¹ mu's optional judge/permission layer can gate extension tools; grant permission interactively or run with judges disabled.

## Quick Start

```text
/advisor            # Enable Advisor Flow (opens picker if unconfigured)
/advisor-models     # Set Executor, Advisor, and optional fallback
/advisor-settings   # Configure gates, modes, privacy, and limits
/advisor-stats      # View outcome adoption and validation stats
```

Or enable and set both models at once:

```text
/advisor executor=openai-codex/gpt-6.1-luna advisor=openai-codex/gpt-6.3-astra
```

Enable **Simple Mode** in `/advisor-settings` for the fastest setup.

![Pi Advisor Settings Panel](https://raw.githubusercontent.com/philipbrembeck/pi-advisor/refs/heads/main/assets/settings.png)

### Commands

| Command                   | Description                                       |
| ------------------------- | ------------------------------------------------- |
| `/advisor`                | Enable the flow and pick models if needed.        |
| `/advisor-manual [focus]` | Request an immediate second opinion.              |
| `/advisor-models`         | Choose Executor, Advisor, and fallback models.    |
| `/advisor-settings`       | Configure behavior, context, privacy, and limits. |
| `/advisor-stats`          | Show outcome adoption and validation pass rates.  |
| `/advisor-off`            | Disable Advisor tools (globally or per-session).  |

> **Tip:** Set `"advisorActivation": "session"` in global `advisor.json` (or in `/advisor-settings`) to keep Advisor tools off by default on each session start.

## Pi Codemode

Call `tools.ask_advisor` directly after gathering deterministic checks:

```js
const checks = await Promise.all(
  ["bun test", "bun run typecheck"].map(async (command) => {
    const result = await tools.bash({ command });
    return {
      command,
      exit_code: result.exit_code,
      truncated: result.truncated,
    };
  })
);

return await tools.ask_advisor({
  draft: JSON.stringify({
    checks,
    remainingRisk: "Runtime behavior needs review.",
  }),
  gitContext: "full",
});
```

Use `draft` for concise summaries (not raw secrets or copied diffs) and `gitContext` for patches so your configured disclosure ceiling applies.

## Privacy & Accounting

- **Global & non-spoofable:** Settings are global; `user` role does not prove human provenance.
- **Controlled context:** Repo access, trusted `AGENTS.md` rules, explicit file/image handoff, tool results, and secret redaction are configurable. Fresh reviews prioritize the current invocation and a complete latest eligible user message within half the remaining history budget; images are capped (4 images, 8 MiB total) for image-capable Advisors.
- **Cost & budget tracking:** Per-response token/cost details, Pi `/cost` integration, optional cumulative footer, and `/advisor-stats` ledger reporting. Follow-ups reuse the redacted payload in memory (5 min TTL, max 3 chained).
- **Localization:** English, German, and French via optional `pi install npm:@juicesharp/rpiv-i18n` and `/languages`.

## Docs & Links

- [Changelog](CHANGELOG.md)
- [MIT License](LICENSE)
- [npm package](https://www.npmjs.com/package/pi-advisor-flow)
- [Configuration & loop gates](https://github.com/philipbrembeck/pi-advisor/blob/main/docs/configuration.md) · [Privacy & data handling](https://github.com/philipbrembeck/pi-advisor/blob/main/docs/privacy.md)
- [Why use an Advisor flow?](https://philipbrembeck.com/writings/2026/07/only-as-much-intelligence-as-you-need)
