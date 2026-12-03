import type {
  EntryRenderer,
  ExtensionAPI,
  MessageRenderer,
  Theme,
} from "@earendil-works/pi-coding-agent";
import { Box, Markdown, Text } from "@earendil-works/pi-tui";

import { getAdvisorSettings } from "../config/state.ts";
import { isString } from "../content-utils.ts";
import { t } from "../i18n.ts";
import { markdownThemeFor } from "../ui/host-theme.ts";
import { rowsFromComponent } from "../ui/rows.ts";
import { formatAdvisorUsage } from "../usage.ts";
import type { TurnGateResultDetails as TurnGateResultRecord } from "./jev-turn-gate.ts";
import { adviceForDisplay, renderAdvisorCallBox } from "./render-common.ts";
import { renderScoutDetails } from "./scout-status.ts";
import type { GateDecision, ScoutToolDetails } from "./types.ts";

interface CallMessageDetails {
  question?: string;
}

// Renderers must tolerate partial details from replayed or older messages.
type TurnGateResultDetails = Partial<TurnGateResultRecord>;

interface LoopResultDetails {
  advisor?: string;
  agentRulesBytes?: number;
  decision?: GateDecision;
  text?: string;
  usage?: unknown;
}

const formatByteSize = (bytes: number) => {
  if (bytes >= 1024 ** 3) {
    return `${(bytes / 1024 ** 3).toFixed(1)} GiB`;
  }

  if (bytes >= 1024 ** 2) {
    return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
  }

  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KiB`;
  }

  return `${bytes} B`;
};

const addAttachmentLine = (
  box: Box,
  details: TurnGateResultDetails | LoopResultDetails | undefined,
  theme: Theme
) => {
  if (details?.agentRulesBytes) {
    box.addChild(
      new Text(
        theme.fg(
          "dim",
          `  AGENTS.md rules attached · ${formatByteSize(details.agentRulesBytes)}`
        ),
        0,
        0
      )
    );
  }
};

const addUsageLine = (
  box: Box,
  details: TurnGateResultDetails | LoopResultDetails | undefined,
  theme: Theme
) => {
  if (getAdvisorSettings().showUsageDetails) {
    const usageText = formatAdvisorUsage(details?.usage);

    if (usageText) {
      box.addChild(new Text(theme.fg("dim", `  Usage: ${usageText}`), 0, 0));
    }
  }

  addAttachmentLine(box, details, theme);
};

const callQuestionRenderer: MessageRenderer<CallMessageDetails> = (
  message,
  _options,
  theme
) => rowsFromComponent(renderAdvisorCallBox(message.details?.question, theme));

const scoutResultRenderer: EntryRenderer<ScoutToolDetails> = (
  entry,
  { expanded },
  theme
) => {
  const box = new Box(1, 1, (text) => theme.bg("customMessageBg", text));
  // SAFETY: appendScoutLifecycleEntry always stores scout details under this customType.
  renderScoutDetails(
    box,
    entry.data as ScoutToolDetails,
    Boolean(expanded),
    theme
  );

  return rowsFromComponent(box);
};

const turnGateResultRenderer: MessageRenderer<TurnGateResultDetails> = (
  message,
  { expanded },
  theme
) => {
  const { details } = message;
  const box = new Box(1, 1, (text) => theme.bg("customMessageBg", text));
  box.addChild(
    new Text(theme.fg("warning", theme.bold("◆ ADVISOR · TURN REVIEW")), 0, 0)
  );

  if (details?.advisor) {
    box.addChild(new Text(theme.fg("dim", `  ${details.advisor}`), 0, 0));
  }

  addUsageLine(box, details, theme);

  if (details?.text) {
    box.addChild(
      new Markdown(
        adviceForDisplay(details.text, Boolean(expanded)),
        0,
        0,
        markdownThemeFor(theme)
      )
    );
  } else {
    box.addChild(
      new Text(
        theme.fg(
          "error",
          isString(message.content)
            ? message.content
            : t("render.turnReviewFailed", "Advisor turn review failed.")
        ),
        0,
        0
      )
    );
  }

  return rowsFromComponent(box);
};

const loopResultRenderer: MessageRenderer<LoopResultDetails> = (
  message,
  { expanded },
  theme
) => {
  const { details } = message;
  const box = new Box(1, 1, (text) => theme.bg("customMessageBg", text));
  box.addChild(
    new Text(
      theme.fg(
        "warning",
        theme.bold(`◆ ADVISOR GATE: ${details?.decision ?? "failure"}`)
      ),
      0,
      0
    )
  );

  if (details?.advisor) {
    box.addChild(new Text(theme.fg("dim", `  ${details.advisor}`), 0, 0));
  }

  addUsageLine(box, details, theme);

  if (details?.text) {
    box.addChild(
      new Markdown(
        adviceForDisplay(details.text, Boolean(expanded)),
        0,
        0,
        markdownThemeFor(theme)
      )
    );
  } else {
    box.addChild(
      new Text(
        theme.fg(
          "error",
          isString(message.content)
            ? message.content
            : t("render.gateFailed", "Advisor gate failed.")
        ),
        0,
        0
      )
    );
  }

  return rowsFromComponent(box);
};

export const registerToolRenderers = (pi: ExtensionAPI): void => {
  pi.registerEntryRenderer?.("advisor-scout-result", scoutResultRenderer);
  pi.registerMessageRenderer?.("advisor-turn-gate-call", callQuestionRenderer);
  pi.registerMessageRenderer?.(
    "advisor-turn-gate-result",
    turnGateResultRenderer
  );
  pi.registerMessageRenderer?.("advisor-loop-call", callQuestionRenderer);
  pi.registerMessageRenderer?.("advisor-loop-result", loopResultRenderer);
};
