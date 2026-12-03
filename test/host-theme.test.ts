import { describe, expect, test } from "bun:test";

import {
  createMarkdownTheme,
  createSettingsListTheme,
} from "../src/ui/host-theme.ts";

const TOKENS = new Set([
  "accent",
  "dim",
  "mdCode",
  "mdCodeBlock",
  "mdCodeBlockBorder",
  "mdHeading",
  "mdHr",
  "mdLink",
  "mdLinkUrl",
  "mdListBullet",
  "mdQuote",
  "mdQuoteBorder",
  "muted",
]);

const strictTheme = {
  bold: (text: string) => `bold:${text}`,
  fg: (color: string, text: string) => {
    if (!TOKENS.has(color)) {
      throw new Error(`Unsupported theme token: ${color}`);
    }

    return `${color}:${text}`;
  },
  italic: (text: string) => `italic:${text}`,
  strikethrough: (text: string) => `strikethrough:${text}`,
  underline: (text: string) => `underline:${text}`,
};

describe("host-compatible theme adapters", () => {
  test("maps Markdown elements to supported semantic theme tokens", () => {
    const theme = createMarkdownTheme(strictTheme);

    expect(theme.heading("title")).toBe("mdHeading:title");
    expect(theme.link("label")).toBe("mdLink:label");
    expect(theme.linkUrl("url")).toBe("mdLinkUrl:url");
    expect(theme.code("inline")).toBe("mdCode:inline");
    expect(theme.codeBlock("block")).toBe("mdCodeBlock:block");
    expect(theme.codeBlockBorder("border")).toBe("mdCodeBlockBorder:border");
    expect(theme.quote("quote")).toBe("mdQuote:quote");
    expect(theme.quoteBorder("border")).toBe("mdQuoteBorder:border");
    expect(theme.hr("rule")).toBe("mdHr:rule");
    expect(theme.listBullet("bullet")).toBe("mdListBullet:bullet");
    expect(theme.bold("bold")).toBe("bold:bold");
    expect(theme.italic("italic")).toBe("italic:italic");
    expect(theme.strikethrough("strike")).toBe("strikethrough:strike");
    expect(theme.underline("underline")).toBe("underline:underline");
  });

  test("preserves the settings list's selected and supporting styles", () => {
    const theme = createSettingsListTheme(strictTheme);

    expect(theme.label("selected", true)).toBe("accent:selected");
    expect(theme.label("plain", false)).toBe("plain");
    expect(theme.value("selected", true)).toBe("accent:selected");
    expect(theme.value("plain", false)).toBe("muted:plain");
    expect(theme.description("detail")).toBe("dim:detail");
    expect(theme.cursor).toBe("accent:→ ");
    expect(theme.hint("hint")).toBe("dim:hint");
  });
});
