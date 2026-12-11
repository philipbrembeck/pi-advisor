import { describe, expect, test } from "bun:test";

import { freshConversation } from "../src/fresh-conversation.ts";
import { asExtensionContext } from "./helpers/extension-context.ts";

const user = (id: string, content: string) => ({
  id,
  message: { content, role: "user" },
  type: "message",
});

const assistant = (id: string, calls: unknown[]) => ({
  id,
  message: { content: calls, role: "assistant" },
  type: "message",
});

const toolCall = (
  id: string,
  name = "bash",
  args: {
    command?: string;
    draft?: string;
    path?: string;
    gitContext?: string;
    includeTrackedFiles?: string[];
    question?: string;
  } = {}
) => ({
  arguments: args,
  id,
  name,
  type: "toolCall",
});

const result = (
  id: string,
  callId: string,
  content: string,
  toolName = "bash"
) => ({
  id,
  message: {
    content,
    role: "toolResult",
    toolCallId: callId,
    toolName,
  },
  type: "message",
});

const context = (entries: unknown[]) =>
  asExtensionContext({
    sessionManager: { buildContextEntries: () => entries },
  });

describe("fresh Advisor conversation selection", () => {
  test("keeps the latest text-bearing user entry and current invocation in original order", () => {
    const entries = [
      user("u1", "freeze lifted"),
      assistant("a1", [{ text: "CI output ".repeat(20), type: "text" }]),
      assistant("a2", [{ text: "CI status: failing", type: "text" }]),
      assistant("a3", [toolCall("current", "bash", { command: "check" })]),
    ];

    const selected = freshConversation(
      context(entries),
      200,
      "current",
      1000,
      10_000,
      {},
      false
    );

    expect(selected.conversation.length).toBeLessThanOrEqual(200);
    expect(selected.conversation).toContain("freeze lifted");
    expect(selected.conversation).toContain('"command":"check"');
    expect(selected.conversation).toContain("CI status: failing");
    expect(selected.conversation.indexOf("freeze lifted")).toBeLessThan(
      selected.conversation.indexOf('"command":"check"')
    );
    expect(selected.requiredEntryIds).toContain("a3");
    expect(selected.requiredEntryIds).toContain("u1");
  });

  test("keeps the current invocation over a competing latest user message", () => {
    const selected = freshConversation(
      context([
        user("u1", "older request"),
        user(
          "u2",
          "latest user message that uses most of the available budget"
        ),
        assistant("a1", [toolCall("current", "bash", { command: "must-run" })]),
      ]),
      120,
      "current",
      1000,
      10_000,
      {},
      false
    );

    expect(selected.conversation).toContain('"command":"must-run"');
    expect(selected.conversation).not.toContain("latest user message");
    expect(selected.conversation).toContain("[Context omitted]");
    expect(selected.requiredEntryIds).toContain("a1");
  });

  test("keeps a current tool exchange atomic while omitting its oversized intervening user message", () => {
    const selected = freshConversation(
      context([
        assistant("a1", [toolCall("current")]),
        user("u1", "oversized latest request ".repeat(8)),
        result("r1", "current", "completed output"),
      ]),
      140,
      "current",
      1000,
      10_000,
      {},
      false
    );

    expect(selected.conversation).toContain("Tool Call: bash");
    expect(selected.conversation).toContain("completed output");
    expect(selected.conversation).not.toContain("oversized latest request");
    expect(selected.conversation).toContain("[Context omitted]");
    expect(selected.requiredEntryIds).toContain("a1");
    expect(selected.requiredEntryIds).toContain("r1");
  });

  test("reports oversized and absent invocations only when an ID was supplied", () => {
    const oversized = freshConversation(
      context([
        assistant("a1", [
          toolCall("current", "bash", { command: "x".repeat(200) }),
        ]),
      ]),
      100,
      "current",
      1000,
      10_000,
      {},
      false
    );

    const absent = freshConversation(
      context([user("u1", "request")]),
      100,
      "not-in-branch",
      1000,
      10_000,
      {},
      false
    );

    const noId = freshConversation(
      context([user("u1", "request")]),
      100,
      undefined,
      1000,
      10_000,
      {},
      false
    );

    expect(oversized.conversation).toContain("Current invocation omitted");
    expect(absent.conversation).toContain("Current invocation unavailable");
    expect(noId.conversation).not.toContain("Current invocation unavailable");
  });

  test("keeps a user entry at the exact half-budget boundary and omits one over it", () => {
    const exactlyAtBoundary = freshConversation(
      context([user("u1", "x".repeat(42))]),
      100,
      undefined,
      1000,
      10_000,
      {},
      false
    );

    const overBoundary = freshConversation(
      context([
        user("u0", "older evidence"),
        user("u1", "x".repeat(43)),
        assistant("a1", [{ text: "recent evidence", type: "text" }]),
      ]),
      100,
      undefined,
      1000,
      10_000,
      {},
      false
    );

    expect(exactlyAtBoundary.conversation).toContain("x".repeat(42));
    expect(exactlyAtBoundary.conversation).not.toContain("[Context omitted]");
    expect(overBoundary.conversation).not.toContain("x".repeat(43));
    expect(overBoundary.conversation).toContain("[Context omitted]");
  });

  test("ALL keeps the complete eligible projected branch unchanged", () => {
    const selected = freshConversation(
      context([
        user("u1", "original request"),
        assistant("a1", [{ text: "complete answer", type: "text" }]),
      ]),
      Number.MAX_SAFE_INTEGER,
      undefined,
      1000,
      10_000,
      {},
      false
    );

    expect(selected.conversation).toBe(
      "User: original request\n\nExecutor: complete answer"
    );
    expect(selected.conversation).not.toContain("[Context omitted]");
  });

  test("does not truncate an oversized latest user entry or attach its identity", () => {
    const selected = freshConversation(
      context([user("u1", "complete request ".repeat(30))]),
      80,
      undefined,
      1000,
      10_000,
      {},
      false
    );

    expect(selected.conversation).toContain("[Context omitted]");
    expect(selected.conversation).not.toContain("complete request");
    expect(selected.conversation).toContain("Latest user message omitted");
    expect(selected.selectedEntryIds).not.toContain("u1");
  });

  test("zero budget emits no history or image marker", () => {
    const selected = freshConversation(
      context([user("u1", "secret"), assistant("a1", [toolCall("c1")])]),
      0,
      "c1"
    );

    expect(selected.conversation).toBe("");
    expect(selected.selectedEntryIds).toEqual([]);
  });

  test("omits orphan tool results and strips private pending Advisor arguments", () => {
    const selected = freshConversation(
      context([
        result("orphan", "missing", "orphan secret output"),
        assistant("a1", [
          toolCall("advisor", "ask_advisor", {
            draft: "private draft",
            gitContext: "summary",
            includeTrackedFiles: ["private.ts"],
            question: "Review this",
          }),
        ]),
      ]),
      500,
      "advisor",
      1000,
      10_000,
      {},
      false
    );

    expect(selected.conversation).toContain("[Context omitted]");
    expect(selected.conversation).toContain('"gitContext":"summary"');
    expect(selected.conversation).toContain('"question":"Review this"');
    expect(selected.conversation).not.toContain("private draft");
    expect(selected.conversation).not.toContain("private.ts");
    expect(selected.conversation).not.toContain("orphan secret output");
  });

  test("preserves Unicode boundaries and separator accounting under tiny budgets", () => {
    const entries = [user("u1", "😀 request"), user("u2", "newer")];

    const selected = freshConversation(
      context(entries),
      23,
      undefined,
      1000,
      10_000,
      {},
      false
    );

    expect(selected.conversation.length).toBeLessThanOrEqual(23);
    expect(selected.conversation).not.toContain("\uD83D\uDE00");
    expect(selected.conversation).toBe("[Context omitted]");
  });

  test("handles no text-bearing user and preserves repeated entries by identity", () => {
    const noTextUser = freshConversation(
      context([
        assistant("a0", [{ text: "assistant evidence", type: "text" }]),
      ]),
      1000,
      undefined,
      1000,
      10_000,
      {},
      false
    );

    const selected = freshConversation(
      context([
        {
          id: "custom",
          message: { content: "custom steer", role: "custom" },
          type: "message",
        },
        {
          id: "image-only",
          message: {
            content: [{ data: "bad", mimeType: "image/png", type: "image" }],
            role: "user",
          },
          type: "message",
        },
        user("u1", "repeat"),
        user("u2", "repeat"),
      ]),
      1000,
      undefined,
      1000,
      10_000,
      {},
      false
    );

    expect(noTextUser.conversation).toContain("Executor: assistant evidence");
    expect(noTextUser.requiredEntryIds).toEqual([]);
    expect(noTextUser.conversation).not.toContain("[Context omitted]");
    expect(selected.conversation).not.toContain("custom steer");
    expect(selected.conversation.match(/User: repeat/gu)).toHaveLength(2);
    expect(selected.requiredEntryIds).toContain("u2");
    expect(selected.requiredEntryIds).not.toContain("image-only");
  });

  test("keeps image-only users optional and excludes custom-role messages", () => {
    const selected = freshConversation(
      context([
        {
          id: "custom",
          message: { content: "extension steer", role: "custom" },
          type: "message",
        },
        {
          id: "image-only",
          message: {
            content: [{ data: "bad", mimeType: "image/png", type: "image" }],
            role: "user",
          },
          type: "message",
        },
        user("latest", "text request"),
      ]),
      1000,
      undefined,
      1000,
      10_000,
      {},
      false,
      true,
      "nonce"
    );

    expect(selected.conversation).not.toContain("extension steer");
    expect(selected.conversation).not.toContain("image-only");
    expect(selected.conversation).toContain("text request");
  });

  test("redacts before selection and applies exact tool policies", () => {
    const entries = [
      user("u1", "password=hunter2"),
      assistant("a1", [toolCall("read", "read", { path: "private" })]),
      result("r1", "read", "private output", "read"),
    ];

    const full = freshConversation(
      context(entries),
      1000,
      undefined,
      1000,
      10_000,
      {},
      true
    );

    const summary = freshConversation(
      context(entries),
      1000,
      undefined,
      1000,
      10_000,
      { read: "summary" },
      false
    );

    const excluded = freshConversation(
      context(entries),
      1000,
      undefined,
      1000,
      10_000,
      { read: "exclude" },
      false
    );

    expect(full.conversation).not.toContain("hunter2");
    expect(full.conversation).toContain("[REDACTED SECRET]");
    expect(summary.conversation).toContain(
      "output omitted by Advisor tool policy"
    );
    expect(summary.conversation).not.toContain("private output");
    expect(excluded.conversation).toContain("excluded by Advisor tool policy");
    expect(excluded.conversation).not.toContain("private output");
  });

  test("does not invent a warning when no current invocation ID is supplied", () => {
    const selected = freshConversation(
      context([user("u1", "current"), assistant("a1", [toolCall("c1")])]),
      1000,
      undefined,
      1000,
      10_000,
      {},
      false
    );

    expect(selected.conversation).not.toContain(
      "Current invocation unavailable"
    );
  });
});
