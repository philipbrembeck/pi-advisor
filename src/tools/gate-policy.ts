import type {
  ExtensionContext,
  ToolCallEvent,
  ToolCallEventResult,
} from "@earendil-works/pi-coding-agent";

import {
  advisorBlockOnBlockedRef,
  getAdvisorMaxCallsPerSession,
  getAdvisorSettings,
  isSimpleMode,
} from "../config/state.ts";
import type { GateFailureMode } from "../config/types.ts";
import type { HerdrAdvisorBlock } from "../herdr-block.ts";
import { herdrAdvisorBlock, notifyHerdrAdvisorFailure } from "../herdr.ts";
import { t } from "../i18n.ts";
import type { AdvisorSessionState } from "../session-state.ts";
import type { AdvisorGateResult, GateFailureCategory } from "./types.ts";

export const updateAdvisorUsageStatus = (
  ctx: ExtensionContext,
  session: AdvisorSessionState
) => {
  if (ctx.hasUI) {
    ctx.ui.setStatus(
      "advisor-usage",
      getAdvisorSettings().showUsageFooter ? session.usageStatus() : undefined
    );
  }
};

export const notifyLocalFailure = (
  ctx: ExtensionContext,
  message: string,
  sessionBlocked = false
) => {
  if (ctx.hasUI) {
    const prefix = sessionBlocked
      ? t(
          "notify.localFailure.blockedPrefix",
          "Advisor gate failure; session blocked:"
        )
      : t("notify.localFailure.failedPrefix", "Advisor consultation failed:");

    ctx.ui.notify(`${prefix} ${message}`, "error");
  }
};

export type GateExecutionEffect =
  "continued" | "tool-blocked" | "session-blocked";

export const gateEffectLabel = (
  effect: GateExecutionEffect,
  decision?: AdvisorGateResult["decision"]
) => {
  if (effect === "tool-blocked") {
    return "current tool blocked";
  }

  if (effect === "session-blocked") {
    return "session blocked";
  }

  return decision === "proceed"
    ? "current tool allowed"
    : "continued by configuration";
};

export const gateFailureEffectForMode = (mode: GateFailureMode) => {
  if (mode === "warn-and-continue") {
    return "continued" as const;
  }

  return mode === "block-tool"
    ? ("tool-blocked" as const)
    : ("session-blocked" as const);
};

export const gateDecisionEffect = (
  decision: AdvisorGateResult["decision"],
  failureMode: GateFailureMode
) => {
  if (decision === "proceed") {
    return "continued" as const;
  }

  return decision === "blocked"
    ? gateFailureEffectForMode(failureMode)
    : ("tool-blocked" as const);
};

export const failureEffect = (
  category: GateFailureCategory,
  message: string,
  ctx: ExtensionContext,
  session: AdvisorSessionState,
  failureMode: GateFailureMode,
  herdrBlock: HerdrAdvisorBlock = herdrAdvisorBlock
) => {
  const effect = gateFailureEffectForMode(failureMode);
  const reason = `Advisor gate ${category}; effect: ${gateEffectLabel(effect)}.`;
  const notification = `Advisor gate ${category}: ${message} Effect: ${gateEffectLabel(effect)}.`;
  notifyLocalFailure(ctx, notification, effect === "session-blocked");
  notifyHerdrAdvisorFailure("Advisor gate failure", reason);

  if (effect === "continued") {
    return { block: false, effect, reason };
  }

  if (effect === "tool-blocked") {
    return { block: true, effect, reason };
  }

  session.block(reason);
  herdrBlock.set(reason);

  if (advisorBlockOnBlockedRef) {
    ctx.abort();
  }

  return { block: true, effect: "session-blocked" as const, reason };
};

export const blockedDecisionEffect = (
  reason: string,
  ctx: ExtensionContext,
  session: AdvisorSessionState,
  failureMode: GateFailureMode,
  herdrBlock: HerdrAdvisorBlock = herdrAdvisorBlock
) => {
  if (failureMode === "warn-and-continue") {
    if (ctx.hasUI) {
      ctx.ui.notify(
        t(
          "notify.gateBlockedContinued.message",
          "Advisor gate returned blocked; continuing by configuration."
        ),
        "warning"
      );
    }

    return { block: false, effect: "continued" as const, reason };
  }

  if (failureMode === "block-tool") {
    return { block: true, effect: "tool-blocked" as const, reason };
  }

  session.block(reason);
  herdrBlock.set(reason);

  if (advisorBlockOnBlockedRef) {
    ctx.abort();
  }

  return { block: true, effect: "session-blocked" as const, reason };
};

export const reserveAdvisorCall = (
  event: ToolCallEvent,
  ctx: ExtensionContext,
  session: AdvisorSessionState,
  reservedCalls: Set<string>
): ToolCallEventResult | undefined => {
  if (event.toolName !== "ask_advisor" || isSimpleMode()) {
    return;
  }

  if (!session.reserveCall(event.toolCallId, getAdvisorMaxCallsPerSession())) {
    const message = "Advisor call budget exhausted for this session.";

    if (ctx.hasUI) {
      ctx.ui.notify(message, "warning");
    }

    notifyHerdrAdvisorFailure("Advisor budget exhausted", message);

    return { block: true, reason: message };
  }

  reservedCalls.add(event.toolCallId);

  return {};
};
