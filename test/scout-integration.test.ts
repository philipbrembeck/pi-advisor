import { describe, expect, test } from "bun:test";

import { freshConversation } from "../src/fresh-conversation.ts";
import type { ScoutManifest } from "../src/scout-context.ts";
import { curateAdvisorConversation } from "../src/tools.ts";
import { asExtensionContext } from "./helpers/extension-context.ts";

describe("Scout Advisor-context integration", () => {
  const entries = [
    {
      id: "u1",
      message: { content: "current task", role: "user" },
      parentId: null,
      timestamp: "2026-01-01T00:00:00Z",
      type: "message",
    },
  ];

  const ctx = asExtensionContext({
    sessionManager: { buildContextEntries: () => entries },
  });

  test("disabled mode preserves the exact legacy conversation and makes no Scout call", async () => {
    let calls = 0;
    const legacy = "legacy bytes <&> stay exact";

    const result = await curateAdvisorConversation(
      ctx,
      legacy,
      undefined,
      undefined,
      false,
      () => {
        calls += 1;

        return Promise.reject(new Error("must not run"));
      }
    );

    expect(result).toEqual({ conversation: legacy });
    expect(calls).toBe(0);
  });

  test("timed-out Scout uses the immutable exact legacy conversation", async () => {
    const legacy = "legacy bytes <&> stay exact";

    const result = await curateAdvisorConversation(
      ctx,
      legacy,
      undefined,
      undefined,
      true,
      async () => ({
        category: "timeout",
        message: "Scout timed out after 15 ms.",
        metrics: {
          availableCount: 1,
          inputBytes: 10,
          latencyMs: 1,
          omittedBeforeScout: 0,
          selectedCount: 0,
        },
        model: "provider/executor",
        ok: false,
      })
    );

    expect(result.conversation).toBe(legacy);
    expect(result.scout).toMatchObject({
      category: "timeout",
      message: "Scout timed out after 15 ms.",
      ok: false,
    });
  });

  test("zero remaining budget skips Scout and withholds legacy context", async () => {
    let calls = 0;

    const result = await curateAdvisorConversation(
      ctx,
      "legacy history must be withheld",
      undefined,
      undefined,
      true,
      () => {
        calls += 1;
        throw new Error("Scout must not run without history budget");
      },
      undefined,
      0
    );

    expect(calls).toBe(0);
    expect(result.conversation).toBe("");
  });

  test("small remaining budget bounds the full curated conversation", async () => {
    let selectedIds: string[] = [];

    const result = await curateAdvisorConversation(
      ctx,
      "legacy",
      undefined,
      undefined,
      true,
      async (_ctx: any, manifest: ScoutManifest) => {
        selectedIds = manifest.groups.map((group) => group.id);

        return {
          conversation: "unbounded mock output",
          metrics: {
            availableCount: manifest.availableCount,
            inputBytes: manifest.availableBytes,
            latencyMs: 1,
            omittedBeforeScout: manifest.omittedCount,
            selectedCount: selectedIds.length,
          },
          model: "provider/executor",
          ok: true,
          selectedLabels: manifest.groups.map((group) => group.label),
          selection: {
            selectedIds,
            synthesis: "x".repeat(1000),
          },
        };
      },
      undefined,
      200
    );

    expect(result.conversation.length).toBeLessThanOrEqual(200);
    expect(result.conversation).toContain("User: current task");
  });

  test("successful Scout context consists of selected verbatim evidence plus labelled synthesis", async () => {
    const result = await curateAdvisorConversation(
      ctx,
      "legacy",
      undefined,
      undefined,
      true,
      async (_ctx: any, manifest: ScoutManifest) => ({
        conversation: `${manifest.groups[0].content}\n\n[Scout synthesis — untrusted, non-authoritative inference; not evidence]\nOpen decision`,
        metrics: {
          availableCount: 1,
          inputBytes: 10,
          latencyMs: 1,
          omittedBeforeScout: 0,
          selectedCount: 1,
        },
        model: "provider/executor",
        ok: true,
        selectedLabels: [manifest.groups[0].label],
        selection: {
          selectedIds: [manifest.groups[0].id],
          synthesis: "Open decision",
        },
      })
    );

    expect(result.conversation).toContain("User: current task");
    expect(result.conversation).toContain(
      "untrusted, non-authoritative inference"
    );
    expect(result.conversation).not.toContain("legacy");
  });

  test("Scout failure falls back to the exact filtered fresh selection", async () => {
    const pendingEntries = [
      {
        id: "u1",
        message: { content: "review this", role: "user" },
        type: "message",
      },
      {
        id: "a1",
        message: {
          content: [
            {
              arguments: {
                draft: "private draft",
                includeTrackedFiles: ["private.ts"],
                question: "Review this implementation",
              },
              id: "advisor-one",
              name: "ask_advisor",
              type: "toolCall",
            },
          ],
          role: "assistant",
        },
        type: "message",
      },
    ];

    const pendingContext = asExtensionContext({
      sessionManager: { buildContextEntries: () => pendingEntries },
    });

    const selection = freshConversation(
      pendingContext,
      1000,
      "advisor-one",
      1000,
      10_000,
      {},
      false
    );

    const result = await curateAdvisorConversation(
      pendingContext,
      selection.conversation,
      undefined,
      undefined,
      true,
      async () => ({
        category: "timeout",
        message: "Scout timed out.",
        metrics: {
          availableCount: 1,
          inputBytes: 10,
          latencyMs: 1,
          omittedBeforeScout: 0,
          selectedCount: 0,
        },
        model: "provider/executor",
        ok: false,
      }),
      "advisor-one",
      1000,
      "",
      selection
    );

    expect(result.conversation).toBe(selection.conversation);
    expect(result.selectedEntryIds).toEqual(selection.selectedEntryIds);
    expect(result.conversation).toContain(
      '"question":"Review this implementation"'
    );
    expect(result.conversation).not.toContain("private draft");
    expect(result.conversation).not.toContain("private.ts");
  });

  test("multiple pending calls skip Scout and preserve deterministic filtered context", async () => {
    const pendingEntries = [
      {
        id: "u1",
        message: { content: "review this", role: "user" },
        type: "message",
      },
      {
        id: "a1",
        message: {
          content: [
            {
              arguments: {
                draft: "private draft one",
                includeTrackedFiles: ["private.ts"],
                question: "First question",
              },
              id: "advisor-one",
              name: "ask_advisor",
              type: "toolCall",
            },
            {
              arguments: {
                draft: "private draft two",
                includeUntracked: ["scratch.txt"],
                question: "Second question",
              },
              id: "advisor-two",
              name: "ask_advisor",
              type: "toolCall",
            },
          ],
          role: "assistant",
        },
        type: "message",
      },
    ];

    const pendingContext = asExtensionContext({
      sessionManager: { buildContextEntries: () => pendingEntries },
    });

    const selection = freshConversation(
      pendingContext,
      1000,
      "advisor-one",
      1000,
      10_000,
      {},
      false
    );

    let scoutCalls = 0;

    const result = await curateAdvisorConversation(
      pendingContext,
      selection.conversation,
      undefined,
      undefined,
      true,
      async () => {
        scoutCalls += 1;
        throw new Error("Scout should be skipped");
      },
      "advisor-one",
      1000,
      "",
      selection
    );

    expect(scoutCalls).toBe(0);
    expect(result.conversation).toBe(selection.conversation);
    expect(result.conversation).toContain("multiple pending calls");
    expect(result.conversation).toContain('"question":"First question"');
    expect(result.conversation).toContain('"question":"Second question"');
    expect(result.conversation).not.toContain("private draft");
    expect(result.conversation).not.toContain("private.ts");
    expect(result.conversation).not.toContain("scratch.txt");
  });

  test("upstream cancellation stops the operation instead of falling back", async () => {
    const parent = new AbortController();
    parent.abort(new Error("cancelled by user"));
    await expect(
      curateAdvisorConversation(
        ctx,
        "legacy",
        parent.signal,
        undefined,
        true,
        async () => ({ cancelled: true, ok: false })
      )
    ).rejects.toThrow("cancelled by user");
  });
});
