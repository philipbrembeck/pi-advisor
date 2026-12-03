import { describe, expect, test } from "bun:test";

import {
  getKeybindings,
  KeybindingsManager,
  TUI_KEYBINDINGS,
} from "@earendil-works/pi-tui";

import {
  adaptKeybindings,
  withKeybindings,
} from "../src/ui/keybindings-bridge.ts";
import { ManualAdvisorDialog } from "../src/ui/manual-dialog.ts";
import { SearchableModelSelector } from "../src/ui/model-selector.ts";
import { rowsFromComponent } from "../src/ui/rows.ts";
import { plainThemeMock } from "./helpers/theme.ts";

describe("host keybinding bridge", () => {
  test("the bundled editor honors a remapped submit and restores the global manager", () => {
    const host = new KeybindingsManager(TUI_KEYBINDINGS, {
      "tui.input.submit": "ctrl+s",
    });

    const before = getKeybindings();
    const submissions: string[] = [];

    const dialog = new ManualAdvisorDialog({
      gitContext: "full",
      initialMessage: "private draft",
      keybindings: host,
      onCancel: () => undefined,
      onSubmit: (request) => submissions.push(request.message ?? ""),
      theme: plainThemeMock,
      tui: { requestRender: () => undefined, terminal: { rows: 24 } },
    });

    const rows = rowsFromComponent(dialog, {
      focused: true,
      keybindings: host,
    });

    const hint = rows.render(100).join("\n");

    expect(hint).toContain("Ctrl+S submit");
    expect(hint).not.toContain("Enter submit");

    rows.handleInput?.("\r");
    expect(submissions).toEqual([]);
    expect(getKeybindings()).toBe(before);
    rows.handleInput?.("\u0013");
    expect(submissions).toEqual(["private draft"]);
    expect(getKeybindings()).toBe(before);
  });

  test("adapts OMP resolved bindings without invoking event-based matches", () => {
    const source = new KeybindingsManager(TUI_KEYBINDINGS);

    const host = Object.assign(source, {
      keysFor(action: string) {
        const keys = source.getResolvedBindings()[action];

        if (action === "tui.select.cancel") {
          return ["ctrl+x" as const];
        }

        return keys ? [keys].flat() : [];
      },
    });

    const bindings = adaptKeybindings(host);

    expect(bindings.matches("\u0018", "tui.select.cancel")).toBe(true);
    expect(bindings.matches("\u001B", "tui.select.cancel")).toBe(false);
  });

  test("shows OMP remapped model picker shortcuts", () => {
    const source = new KeybindingsManager(TUI_KEYBINDINGS, {
      "tui.select.cancel": "ctrl+x",
      "tui.select.confirm": "ctrl+k",
    });

    const host = Object.assign(source, {
      keysFor: (action: string) => {
        const keys = source.getResolvedBindings()[action];

        if (!keys) {
          return [];
        }

        return Array.isArray(keys) ? keys : [keys];
      },
    });

    const keybindings = adaptKeybindings(host);

    const selector = new SearchableModelSelector({
      allOptions: ["provider/one"],
      currentOption: "provider/one",
      keybindings,
      onCancel: () => undefined,
      onSelect: () => undefined,
      theme: plainThemeMock,
      title: "Select model",
      tui: { requestRender: () => undefined },
    });

    const rows = rowsFromComponent(selector, { focused: true, keybindings });

    const hint = rows.render(100).join("\n");

    expect(hint).toContain("Ctrl+K: select");
    expect(hint).toContain("Ctrl+X: cancel");
    expect(hint).not.toContain("Enter: select");
  });

  test("preserves an explicitly disabled submit binding", () => {
    const source = new KeybindingsManager(TUI_KEYBINDINGS, {
      "tui.input.submit": [],
    });

    const host = Object.assign(source, {
      keysFor: (action: string) => {
        const keys = source.getResolvedBindings()[action];

        if (!keys) {
          return [];
        }

        return Array.isArray(keys) ? keys : [keys];
      },
    });

    const keybindings = adaptKeybindings(host);
    const submissions: string[] = [];

    const dialog = new ManualAdvisorDialog({
      gitContext: "summary",
      keybindings,
      onCancel: () => undefined,
      onSubmit: (request) => submissions.push(request.message ?? ""),
      theme: plainThemeMock,
      tui: { requestRender: () => undefined, terminal: { rows: 24 } },
    });

    const rows = rowsFromComponent(dialog, { focused: true, keybindings });

    rows.handleInput?.("\r");
    rows.handleInput?.("\u0013");

    expect(submissions).toEqual([]);
    expect(rows.render(100).join("\n")).toContain("— submit");
  });

  test("restores nested manager overrides after errors", () => {
    const before = getKeybindings();
    const first = new KeybindingsManager(TUI_KEYBINDINGS);
    const second = new KeybindingsManager(TUI_KEYBINDINGS);

    expect(() =>
      withKeybindings(first, () => {
        expect(getKeybindings()).toBe(first);
        withKeybindings(second, () => {
          throw new Error("stop");
        });
      })
    ).toThrow("stop");
    expect(getKeybindings()).toBe(before);
  });
});
