# Provider compatibility reports

pi-advisor uses the models, authentication and streams supplied by Pi. A provider
recipe must not add provider-specific configuration or logic to this extension.

## A2Agent: configuration and verification scope

[A2Agent](https://a2agent.me/) exposes OpenAI-compatible and Anthropic-compatible
endpoints. Configure a custom provider in Pi first, using the exact model ID
returned by the endpoint. For OpenAI Chat Completions use
`https://api.a2agent.me/v1`; for Anthropic Messages use
`https://api.a2agent.me`. Keep these as separate protocol configurations.

Store the credential through Pi's supported authentication/configuration flow;
never put a real key in this repository or a compatibility report. Reload Pi,
confirm that the model appears in Pi's catalog, and select it through
`/advisor-models`. Existing `advisor`/`executor` references are full
`provider/model` identities. Do not change the independent Jev classifier URL.

### Reporting a result

This recipe alone is not a claim of live compatibility or endorsement. Record:

- Pi and pi-advisor versions/commits, provider API, exact model ID and test date.
- Whether an Advisor call completed and streamed text through Pi's registry.
- Cancellation and invalid-key outcomes, without prompts or credentials.
- Tool calling and other capabilities only when actually exercised; a text-only
  Advisor result does not establish tool-calling or Responses API compatibility.

Start with synthetic prompts and a small request budget. If a failure belongs to
Pi's provider implementation, report it there rather than adding a provider
special case to pi-advisor. Credits and technical support do not imply a listing,
recommendation or guarantee.

## Initial report: 2026-12-14

- pi-advisor base: `37589547f7bc05c4e2498dce39b8fa19f260f5d4`;
  Pi packages: 1.7.0; Bun: 1.4.5.
- A synthetic call used Pi's real model registry and pi-advisor's
  `resolveConfiguredModel` / `collectTextStream`, OpenAI Chat Completions at
  `https://api.a2agent.me/v1`, model `deepseek-v4-flash`.
- **Not verified:** the request completed but the collected ordinary text was
  empty; the 1024-token-budget attempt collected two characters of thinking.
  A prior 64-token attempt also returned no ordinary text. This does not yet
  establish whether the cause is provider output, Pi decoding or the recipe.
- Offline model-stream checks pass, including custom-provider IDs containing a
  slash and registry-owned authentication. Those checks are not a substitute
  for the unresolved live text result.
- Streaming tools, Responses, Anthropic, UI activation and full Executor/Advisor
  sessions were not live-verified. Do not list this provider as verified yet.
