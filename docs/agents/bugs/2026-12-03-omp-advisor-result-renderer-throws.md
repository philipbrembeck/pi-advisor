---
date: 2026-12-03
repository: pi-advisor
branch: main
commit: 997ea781
severity: high
status: fixed
verified_by: 2 independent refutations in isolated contexts
---

# OMP: Advisor result renderer throws

## What breaks

OMP 19.2.1 cannot render the custom Advisor result because the renderer throws for partial and final results.

## Where

`src/tools/register-ask-advisor.ts:523` (`renderResult`); `src/tools/render-advisor-result.ts:289` (`renderAdvisorResult`)

## Trigger

OMP calls the registered `ask_advisor` result renderer with the tool's arguments as its fourth argument, for example `{ question: "test" }`.

## Why it happens

The callback casts the fourth argument to Pi's render context and passes it through. `renderAdvisorResult` reads `context.state.box`, but OMP supplies tool arguments instead of an object with `state` and `invalidate`.

## Reproduction

A refuter captured the registered tool and called its renderer with OMP's documented fourth-argument shape:

```ts
tool.renderResult(
  { content: [{ type: "text", text: "hello" }], details: {} },
  { isPartial: true, expanded: false },
  {},
  { question: "test" }
);
```

Both partial and final calls produced:

```text
TypeError: undefined is not an object (evaluating 'context.state.box')
```

The reproduction invokes the registered callback directly, not the live OMP TUI. A separate inspection verified the OMP 19.2.1 callback signature and call path.

## Suggested fix

Adapt the renderer callback to each host's argument contract and maintain any required streaming state per tool call. Test partial and final rendering through OMP's registered-tool wrapper.

## Verification

The registered callback now preserves Pi's render-context identity when the Pi context shape is present. For OMP's argument-shaped or absent fourth value, it creates invocation-local, timer-free render state. Regression tests cover partial/final callbacks with OMP arguments, undefined context and invalid context-like arguments; they verify no redraw timers are scheduled. A local OMP mock-provider PTY run executed a same-model skipped `ask_advisor` call and completed without this exception. The custom result row was not visibly asserted, so successful result-card and genuine Advisor-stream rendering remain unverified.
