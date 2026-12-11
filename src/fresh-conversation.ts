import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

import {
  advisorRedactSecretsRef,
  advisorToolPoliciesRef,
  advisorToolResultMaxBytesRef,
  advisorToolResultMaxLinesRef,
} from "./config/state.ts";
import type { AdvisorToolPolicies } from "./config/types.ts";
import {
  CONVERSATION_SEPARATOR,
  selectWithinBudget,
} from "./fresh-conversation-budget.ts";
import type { SelectionInput } from "./fresh-conversation-budget.ts";
import {
  groupFreshEntries,
  latestTextUserIndex,
  orderedEntries,
  pendingCallCount,
} from "./fresh-conversation-data.ts";
import {
  indexFreshEntries,
  serializeFreshEntries,
} from "./fresh-conversation-index.ts";
import type { SerializedEntry } from "./fresh-conversation-index.ts";
import { completeSelection } from "./fresh-conversation-result.ts";
import type { FreshConversationSelection } from "./fresh-conversation-result.ts";
import { sessionContextEntries } from "./session-context.ts";

export type { FreshConversationSelection } from "./fresh-conversation-result.ts";

interface PreparedSelection {
  allEntries: SerializedEntry[];
  allFits: boolean;
  completeConversation: string;
  input: SelectionInput;
}

const countPending = (
  source: unknown[],
  currentAssistantIndex: number,
  resultsByCall: Map<string, number[]>
) => pendingCallCount(source, currentAssistantIndex, resultsByCall) > 1;

const prepareSelection = (
  ctx: ExtensionContext,
  maxChars: number,
  currentInvocationId: string | undefined,
  toolResultMaxLines: number,
  toolResultMaxBytes: number,
  policies: AdvisorToolPolicies,
  redact: boolean,
  describeImages: boolean,
  imageNonce: string
): PreparedSelection => {
  const source = sessionContextEntries(ctx);

  const indexed = indexFreshEntries(source);

  const currentOwner = currentInvocationId
    ? indexed.callOwners.get(currentInvocationId)
    : undefined;

  const currentAssistantIndex = currentOwner?.index ?? -1;

  const { orphanResults, serialized } = serializeFreshEntries(
    source,
    {
      completedCallIds: indexed.completedCallIds,
      currentAssistantIndex,
      describeImages,
      imageNonce,
      policies,
      redact,
      toolResultMaxBytes,
      toolResultMaxLines,
    },
    indexed.callOwners
  );

  const groups = groupFreshEntries(
    source,
    serialized,
    indexed.resultsByCall,
    indexed.callOwners
  );

  const latestUserIndex = latestTextUserIndex(source, serialized, redact);

  const currentGroup = currentOwner
    ? groups.find((group) => group.indexes.includes(currentOwner.index))
    : undefined;

  const pendingSiblings = countPending(
    source,
    currentAssistantIndex,
    indexed.resultsByCall
  );

  const currentInvocationUnavailable =
    currentInvocationId !== undefined && !currentOwner;

  const allEntries = orderedEntries(serialized.keys(), serialized);

  const completeConversation = allEntries
    .map((entry) => entry.text)
    .join(CONVERSATION_SEPARATOR);

  const latestUser = serialized.get(latestUserIndex);

  const latestUserFitsShare =
    !latestUser ||
    latestUser.text.length + CONVERSATION_SEPARATOR.length <=
      Math.floor(maxChars / 2);

  const allFits =
    completeConversation.length <= maxChars && latestUserFitsShare;

  const input: SelectionInput = {
    currentInvocationId,
    currentGroup,
    currentInvocationUnavailable,
    contextOmissions:
      !allFits || orphanResults > 0 || currentInvocationUnavailable,
    groups,
    latestUserIndex,
    maxChars,
    orphanResults,
    pendingSiblings,
    serialized,
  };

  return { allEntries, allFits, completeConversation, input };
};

export const freshConversation = (
  ctx: ExtensionContext,
  maxChars: number,
  currentInvocationId?: string,
  toolResultMaxLines = advisorToolResultMaxLinesRef,
  toolResultMaxBytes = advisorToolResultMaxBytesRef,
  policies: AdvisorToolPolicies = advisorToolPoliciesRef,
  redact = advisorRedactSecretsRef,
  describeImages = false,
  imageNonce = ""
): FreshConversationSelection => {
  if (maxChars <= 0) {
    return {
      conversation: "",
      currentInvocationUnavailable: currentInvocationId !== undefined,
      entries: [],
      requiredEntryIds: [],
      selectedEntryIds: [],
      siblingResultsUnavailable: false,
    };
  }

  const prepared = prepareSelection(
    ctx,
    maxChars,
    currentInvocationId,
    toolResultMaxLines,
    toolResultMaxBytes,
    policies,
    redact,
    describeImages,
    imageNonce
  );

  const { allEntries, allFits, completeConversation, input } = prepared;

  if (
    allFits &&
    input.orphanResults === 0 &&
    !input.currentInvocationUnavailable &&
    !input.pendingSiblings
  ) {
    return completeSelection(
      completeConversation,
      allEntries,
      input.latestUserIndex,
      input.currentGroup,
      input.serialized
    );
  }

  return selectWithinBudget(input);
};
