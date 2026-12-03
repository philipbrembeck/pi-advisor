---
date: 2026-12-03
repository: pi-advisor
branch: main
commit: 997ea781
severity: high
status: fixed
verified_by: 2 independent refutations in isolated contexts
---

# Manual Advisor dialog submits with the wrong key

## What breaks

Pressing Enter can submit an Advisor request even when the user has configured a different submit key.

## Where

`package.json:47` (build), `src/ui/manual-dialog.ts:93` (`ManualAdvisorDialog`)

## Trigger

Set Pi's `tui.input.submit` binding to `ctrl+s`, open `/advisor-manual` with a draft, and press Enter while the editor is focused.

## Why it happens

The build bundles a separate copy of the legacy TUI. Its `Editor` reads its own default keybinding manager rather than the host manager passed to the dialog. The outer dialog forwards Enter to that editor, which uses its default submit binding and calls `onSubmit`.

## Reproduction

An independent refuter imported `ManualAdvisorDialog` from the built bundle, supplied a host keybinding manager configured with `tui.input.submit: ctrl+s`, set the draft to `private draft` and Git context to `full`, and sent `\r` to `handleInput`. The assertion that no submission occurred failed:

```text
Host bindings: [ "ctrl+s" ]
Submissions after Enter: [{"gitContext":"full","message":"private draft"}]
AssertionError: Enter must not submit when host submit is Ctrl+S
```

This exercised the bundled dialog directly, not the reloaded Pi TUI. The full script and output are in the review session's independent reproduction result.

## Suggested fix

Synchronize or inject the host's configured keybindings into the bundled input controls without breaking OMP compatibility. Add a built-artifact regression test that checks both Enter and the configured submit key, plus other affected controls.

## Verification

`rowsFromComponent()` now scopes the host's resolved keybindings around the bundled editor's synchronous render/input calls. The built-bundle regression test confirms Enter does not submit with Ctrl+S configured, Ctrl+S submits once, and the shortcut hint reflects the remap. A reloaded Pi TUI smoke test also opened `/advisor-manual`, showed `Ctrl+S submit`, and kept the dialog open after Enter.
