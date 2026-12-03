import * as PiCodingAgent from "@earendil-works/pi-coding-agent";
import type { Theme } from "@earendil-works/pi-coding-agent";
import type { MarkdownTheme, SettingsListTheme } from "@earendil-works/pi-tui";

export type ThemeStyleFunctions = Pick<Theme, "fg"> &
  Partial<Pick<Theme, "bold" | "italic" | "strikethrough" | "underline">>;

export const createMarkdownTheme = (
  theme: ThemeStyleFunctions
): MarkdownTheme => ({
  heading: (text) => theme.fg("mdHeading", text),
  link: (text) => theme.fg("mdLink", text),
  linkUrl: (text) => theme.fg("mdLinkUrl", text),
  code: (text) => theme.fg("mdCode", text),
  codeBlock: (text) => theme.fg("mdCodeBlock", text),
  codeBlockBorder: (text) => theme.fg("mdCodeBlockBorder", text),
  quote: (text) => theme.fg("mdQuote", text),
  quoteBorder: (text) => theme.fg("mdQuoteBorder", text),
  hr: (text) => theme.fg("mdHr", text),
  listBullet: (text) => theme.fg("mdListBullet", text),
  bold: (text) => theme.bold?.(text) ?? text,
  italic: (text) => theme.italic?.(text) ?? text,
  strikethrough: (text) => theme.strikethrough?.(text) ?? text,
  underline: (text) => theme.underline?.(text) ?? text,
});

export const markdownThemeFor = (theme: ThemeStyleFunctions): MarkdownTheme =>
  PiCodingAgent.getMarkdownTheme?.() ?? createMarkdownTheme(theme);

export const createSettingsListTheme = (
  theme: Pick<Theme, "fg">
): SettingsListTheme => ({
  label: (text, selected) => (selected ? theme.fg("accent", text) : text),
  value: (text, selected) =>
    selected ? theme.fg("accent", text) : theme.fg("muted", text),
  description: (text) => theme.fg("dim", text),
  cursor: theme.fg("accent", "→ "),
  hint: (text) => theme.fg("dim", text),
});

export const settingsListThemeFor = (
  theme: Pick<Theme, "fg">
): SettingsListTheme =>
  PiCodingAgent.getSettingsListTheme?.() ?? createSettingsListTheme(theme);
