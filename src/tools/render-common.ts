import type { Theme } from "@earendil-works/pi-coding-agent";
import {
  Box,
  Markdown,
  Text,
  truncateToWidth,
  visibleWidth,
} from "@earendil-works/pi-tui";
import type { Component } from "@earendil-works/pi-tui";

import { advisorCollapseResponsesRef } from "../config/state.ts";
import { t } from "../i18n.ts";
import { piHideThinkingEnabled } from "../pi-settings.ts";
import { markdownThemeFor } from "../ui/host-theme.ts";

export const SPINNER_FRAMES = [
  "⠋",
  "⠙",
  "⠹",
  "⠸",
  "⠼",
  "⠴",
  "⠦",
  "⠧",
  "⠇",
  "⠏",
];

const THINKING_PREFIX = "  ";
const THINKING_PREFIX_WIDTH = visibleWidth(THINKING_PREFIX);

export type ThinkingTheme = Pick<Theme, "fg"> &
  Partial<Pick<Theme, "bold" | "italic" | "strikethrough" | "underline">>;

/** Shared no-op for interface-required methods that manage no state. */
export const noop = (): void => undefined;

/** Renders nested-model thinking as Markdown with the compact speech-bubble cue; the prefix is added after parsing so it cannot change block syntax. */
class ThinkingMarkdown implements Component {
  private readonly markdown: Markdown;
  private readonly prefix: string;

  constructor(thinking: string, theme: ThinkingTheme) {
    this.markdown = new Markdown(
      thinking.trim(),
      0,
      0,
      markdownThemeFor(theme),
      {
        color: (text) => theme.fg("thinkingText", text),
        italic: true,
      }
    );
    this.prefix = theme.fg("thinkingText", THINKING_PREFIX);
  }

  render(width: number): string[] {
    const renderWidth = Math.max(1, Math.floor(width));
    const contentWidth = Math.max(1, renderWidth - THINKING_PREFIX_WIDTH);
    const lines = this.markdown.render(contentWidth);

    return lines.map((line, index) =>
      truncateToWidth(
        index === 0 ? `${this.prefix}${line}` : line,
        renderWidth,
        ""
      )
    );
  }

  invalidate(): void {
    this.markdown.invalidate();
  }
}

/** Collapsed placeholder shown when Pi's hide_thinking setting is on. */
const hiddenThinkingLabel = (theme: ThinkingTheme): Component => {
  const label = theme.fg(
    "thinkingText",
    `${THINKING_PREFIX}${t("render.thinking", "Thinking…")}`
  );

  return {
    invalidate: noop,
    render: () => [label],
  };
};

export const renderThinkingMarkdown = (
  thinking: string,
  theme: ThinkingTheme
): Component =>
  piHideThinkingEnabled()
    ? hiddenThinkingLabel(theme)
    : new ThinkingMarkdown(thinking, theme);

export const resolveAdvisorRequest = (question?: string) =>
  question?.trim() || undefined;

export const renderAdvisorCallBox = (
  question: string | undefined,
  theme: Theme,
  followUp = false
) => {
  const box = new Box(1, 1, (text) => theme.bg("customMessageBg", text));
  const label = theme.fg("customMessageLabel", theme.bold("[advisor]"));

  const title = theme.fg(
    "customMessageText",
    followUp
      ? `${t("render.executorToAdvisor", "Executor → Advisor")} · ${t("render.followUp", "Follow-up")}`
      : t("render.executorToAdvisor", "Executor → Advisor")
  );

  box.addChild(
    new Text(
      question
        ? `${label} ${title}\n${theme.fg("dim", `  ${question}`)}`
        : `${label} ${title}`,
      0,
      0
    )
  );

  return box;
};

const COLLAPSED_ADVICE_LINES = 12;

// The system prompt requires this exact first line, so the match is exact too.
const SOUND_VERDICT = /^Verdict:\s*sound$/u;

export const hasSoundVerdict = (advice: string) =>
  SOUND_VERDICT.test(
    (advice.split("\n").find((line) => line.trim()) ?? "").trim()
  );

/** The single Advisor response header shared by tool and manual renderers. */
export const renderAdvisorResponseHeader = (sound: boolean, theme: Theme) =>
  sound
    ? theme.fg(
        "accent",
        theme.bold(`◆ ADVISOR · ${t("render.sound", "SOUND")}`)
      )
    : theme.fg(
        "warning",
        theme.bold(`◆ ADVISOR ${t("render.response", "RESPONSE")}`)
      );

export const adviceForDisplay = (advice: string, expanded: boolean) => {
  if (!advisorCollapseResponsesRef || expanded) {
    return advice;
  }

  const lines = advice.split("\n");

  if (lines.length <= COLLAPSED_ADVICE_LINES) {
    return advice;
  }

  return `${lines.slice(0, COLLAPSED_ADVICE_LINES).join("\n")}\n\n… (${lines.length - COLLAPSED_ADVICE_LINES} more lines, Ctrl+O to expand)`;
};
