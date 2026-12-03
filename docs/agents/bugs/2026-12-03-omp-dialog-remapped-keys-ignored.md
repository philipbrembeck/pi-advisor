---
date: 2026-12-03
repository: pi-advisor
branch: main
commit: 997ea781
severity: medium
status: fixed
verified_by: 2 independent refutations in isolated contexts
---

# OMP: dialog keybinding remaps are ignored

## What breaks

Custom keybindings for Advisor model-picker and manual-dialog actions are not recognized on OMP 19.2.1.

## Where

`src/ui/searchable-model-list.ts:253`; `src/ui/manual-dialog.ts:310-320`

## Trigger

Configure OMP's `tui.select.cancel` as `ctrl+x`, open an Advisor dialog, and press Ctrl+X.

## Why it happens

OMP's custom rows view forwards raw key strings to `handleInput`, but its keybinding manager's `matches` method expects a `KeyEvent` object with `id` and `kind`. The dialog passes the raw string directly. Explicit default-key fallbacks keep some default keys working, masking the failure.

## Reproduction

Inside an interactive OMP 19.2.1 process, an independent probe obtained the keybinding manager passed to `ctx.ui.custom`, set `tui.select.cancel` to `ctrl+x`, and evaluated:

```ts
kb.matches("\x18", "tui.select.cancel");
kb.matches({ id: "ctrl+x", kind: "press" }, "tui.select.cancel");
```

The raw string returned `false`; the key event returned `true`. The probe did not successfully drive the actual Advisor dialog in OMP, so the end-to-end user interaction remains unverified.

## Suggested fix

Adapt raw input into the host keybinding manager's expected event form, preserving Pi's string-based contract. Add OMP tests covering remapped selection and cancellation keys.

## Verification

`adaptKeybindings()` now snapshots OMP's resolved `keysFor()` values into the bundled Pi keybinding manager; the row adapter scopes that manager around control input/rendering. The dialogs no longer use hard-coded Enter/Escape fallbacks to override configured bindings, and shortcut hints show the resolved keys. A reloaded OMP 19.2.1 PTY smoke test verified model-picker Ctrl+X cancellation, model navigation, manual Enter non-submission and Ctrl+S submission, plus settings navigation/cancellation with remapped keys.
