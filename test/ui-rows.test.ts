import { describe, expect, test } from "bun:test";

import type { Component, Focusable } from "@earendil-works/pi-tui";

import { rowsFromComponent } from "../src/ui/rows.ts";

describe("legacy component rows adapter", () => {
  test("forwards rendering, input, focus, invalidation, and disposal", () => {
    const calls: string[] = [];

    const component: Component & Focusable & { dispose: () => void } = {
      focused: false,
      handleInput(data) {
        calls.push(`input:${data}`);
      },
      invalidate() {
        calls.push("invalidate");
      },
      render(width) {
        return [`${width}:${this.focused}`];
      },
      dispose() {
        calls.push("dispose");
      },
    };

    const rows = rowsFromComponent(component, { focused: true });

    expect(rows.render(24)).toEqual(["24:true"]);
    rows.handleInput?.("\u001B[A");
    rows.focused = false;
    rows.invalidate();
    rows.dispose?.();

    expect(component.focused).toBe(false);
    expect(calls).toEqual(["input:\u001B[A", "invalidate", "dispose"]);
  });
});
