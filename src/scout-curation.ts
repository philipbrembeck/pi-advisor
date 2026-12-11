import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

import { effectiveExecutorRef } from "./child-session.ts";
import { advisorScoutEnabledRef } from "./config/state.ts";
import type { FreshConversationSelection } from "./fresh-conversation.ts";
import {
  buildScoutManifest,
  reconstructScoutConversation,
  SCOUT_MANIFEST_MAX_BYTES,
} from "./scout-context.ts";
import { runAdvisorScout } from "./scout.ts";
import type { ScoutLifecycleEvent, ScoutOutcome } from "./scout.ts";

/** Runs Scout over the manifested branch and reconstructs the curated
 * conversation, falling back to the exact legacy conversation on any
 * non-cancellation Scout failure. */
export const curateAdvisorConversation = async (
  ctx: ExtensionContext,
  legacyConversation: string,
  signal?: AbortSignal,
  onScout?: (event: ScoutLifecycleEvent) => void,
  enabled = advisorScoutEnabledRef,
  runScout: typeof runAdvisorScout = runAdvisorScout,
  currentInvocationId?: string,
  maxChars?: number,
  imageNonce = "",
  freshSelection?: FreshConversationSelection
): Promise<{
  conversation: string;
  scout?: Exclude<ScoutOutcome, { cancelled: true }>;
  selectedEntryIds?: string[];
}> => {
  if (!enabled) {
    return {
      conversation: legacyConversation,
      selectedEntryIds: freshSelection?.selectedEntryIds,
    };
  }

  if (maxChars !== undefined && maxChars <= 0) {
    return { conversation: "", selectedEntryIds: [] };
  }

  if (freshSelection?.siblingResultsUnavailable) {
    return {
      conversation: legacyConversation,
      selectedEntryIds: freshSelection.selectedEntryIds,
    };
  }

  const built = buildScoutManifest(ctx, {
    currentInvocationId,
    freshSelection,
    imageNonce,
    maxConversationChars: maxChars,
    maxManifestBytes: SCOUT_MANIFEST_MAX_BYTES,
  });

  if (!built.ok) {
    const scout: Exclude<ScoutOutcome, { cancelled: true }> = {
      category: built.reason,
      message: built.message,
      metrics: {
        availableCount: 0,
        inputBytes: 0,
        latencyMs: 0,
        omittedBeforeScout: 0,
        selectedCount: 0,
      },
      model: effectiveExecutorRef(ctx),
      ok: false,
    };

    onScout?.({ outcome: scout, type: "fallback" });

    return {
      conversation: legacyConversation,
      scout,
      selectedEntryIds: freshSelection?.selectedEntryIds,
    };
  }

  const outcome = await runScout(ctx, built.manifest, signal, onScout);

  if (!outcome.ok && outcome.cancelled) {
    throw signal?.reason instanceof Error
      ? signal.reason
      : new Error("Advisor operation cancelled during Scout.");
  }

  if (outcome.ok) {
    const selected = new Set(outcome.selection.selectedIds);

    const selectedEntryIds = built.manifest.groups
      .filter((group) => group.required || selected.has(group.id))
      .flatMap((group) => group.entryIds ?? []);

    const conversation =
      maxChars === undefined
        ? outcome.conversation
        : reconstructScoutConversation(
            built.manifest,
            outcome.selection.selectedIds,
            outcome.selection.synthesis,
            maxChars
          );

    return { conversation, scout: outcome, selectedEntryIds };
  }

  return {
    conversation: legacyConversation,
    scout: outcome,
    selectedEntryIds: freshSelection?.selectedEntryIds,
  };
};
