import { entriesLength, orderedEntries } from "./fresh-conversation-data.ts";
import type { EntryGroup } from "./fresh-conversation-data.ts";
import type { SerializedEntry } from "./fresh-conversation-index.ts";
import { requiredEntryIds } from "./fresh-conversation-result.ts";
import type { FreshConversationSelection } from "./fresh-conversation-result.ts";

export const CONVERSATION_SEPARATOR = "\n\n";

const CONTEXT_OMITTED = "[Context omitted]";

const SIBLING_NOTICE =
  "Current assistant entry has multiple pending calls; sibling results are unavailable.";

export interface SelectionInput {
  currentInvocationId?: string;
  currentGroup?: EntryGroup;
  currentInvocationUnavailable: boolean;
  contextOmissions: boolean;
  groups: EntryGroup[];
  latestUserIndex: number;
  maxChars: number;
  orphanResults: number;
  pendingSiblings: boolean;
  serialized: Map<number, SerializedEntry>;
}

const safePrefix = (value: string, maxChars: number) => {
  let result = "";

  for (const character of value) {
    if (result.length + character.length > maxChars) {
      break;
    }

    result += character;
  }

  return result;
};

const selectionNoticeLength = (input: SelectionInput) => {
  const prefix = input.contextOmissions ? CONTEXT_OMITTED.length : 0;

  const sibling = input.pendingSiblings
    ? SIBLING_NOTICE.length + (prefix ? 1 : 0)
    : 0;

  return prefix + sibling + CONVERSATION_SEPARATOR.length;
};

const requiredSelection = (input: SelectionInput) => {
  const selected = new Set<number>();
  const { currentGroup, currentInvocationId, maxChars, serialized } = input;

  const fits = (candidate: Set<number>) =>
    selectionNoticeLength(input) + entriesLength(candidate, serialized) <=
    maxChars;

  let currentOmitted = input.currentInvocationUnavailable;

  if (currentGroup && fits(new Set(currentGroup.indexes))) {
    for (const index of currentGroup.indexes) {
      selected.add(index);
    }
  } else if (currentInvocationId !== undefined) {
    currentOmitted = true;
  }

  let latestUserOmission: string | undefined;
  const { latestUserIndex } = input;

  if (latestUserIndex !== -1 && !selected.has(latestUserIndex)) {
    const latest = serialized.get(latestUserIndex);
    const share = Math.floor(maxChars / 2);

    const markerCost = input.contextOmissions ? CONTEXT_OMITTED.length : 0;

    const cost =
      (latest?.text.length ?? 0) + CONVERSATION_SEPARATOR.length + markerCost;

    if (!latest || cost > share) {
      latestUserOmission =
        "Latest user message omitted: it exceeds its reserved share.";
    } else {
      const candidate = new Set(selected);
      candidate.add(latestUserIndex);

      if (fits(candidate)) {
        selected.add(latestUserIndex);
      } else {
        latestUserOmission = currentGroup
          ? "Latest user message omitted: it does not fit with the current invocation."
          : "Latest user message omitted: it does not fit the remaining budget.";
      }
    }
  }

  return { currentOmitted, latestUserOmission, selected };
};

const fillRecentGroups = (
  selected: Set<number>,
  groups: EntryGroup[],
  input: SelectionInput,
  protectedIndexes: Set<number>
) => {
  const { maxChars, serialized } = input;

  const fits = (candidate: Set<number>) =>
    selectionNoticeLength(input) + entriesLength(candidate, serialized) <=
    maxChars;

  for (const group of groups.toReversed()) {
    if (
      group.indexes.some((index) => protectedIndexes.has(index)) ||
      group.indexes.some((index) => selected.has(index))
    ) {
      continue;
    }

    const candidate = new Set(selected);

    for (const index of group.indexes) {
      candidate.add(index);
    }

    if (fits(candidate)) {
      for (const index of candidate) {
        selected.add(index);
      }
    }
  }
};

const omissionDetails = (
  latestUserOmission: string | undefined,
  currentOmitted: boolean,
  currentInvocationUnavailable: boolean
) => {
  const details: string[] = [];

  if (latestUserOmission) {
    details.push(latestUserOmission);
  }

  if (currentOmitted) {
    details.push(
      currentInvocationUnavailable
        ? "Current invocation unavailable in the projected context."
        : "Current invocation omitted: it does not fit the available budget."
    );
  }

  return details;
};

const selectedResult = (
  input: SelectionInput,
  selected: Set<number>,
  currentOmitted: boolean,
  latestUserOmission: string | undefined
): FreshConversationSelection => {
  const {
    currentGroup,
    currentInvocationUnavailable,
    latestUserIndex,
    maxChars,
    orphanResults,
    pendingSiblings,
    serialized,
  } = input;

  const omittedEntries = [...serialized.keys()].some(
    (index) => !selected.has(index)
  );

  const needsContextMarker =
    omittedEntries || orphanResults > 0 || currentOmitted;

  const entries = orderedEntries(selected, serialized);

  const evidence = entries
    .map((entry) => entry.text)
    .join(CONVERSATION_SEPARATOR);

  let marker = needsContextMarker ? CONTEXT_OMITTED : "";

  if (pendingSiblings) {
    marker = marker ? `${marker}\n${SIBLING_NOTICE}` : SIBLING_NOTICE;
  }

  for (const detail of omissionDetails(
    latestUserOmission,
    currentOmitted,
    currentInvocationUnavailable
  )) {
    const candidate = `${marker}\n${detail}`;
    const separator = evidence ? CONVERSATION_SEPARATOR : "";

    if (
      marker &&
      candidate.length + separator.length + evidence.length <= maxChars
    ) {
      marker = candidate;
    }
  }

  if (!marker) {
    return {
      conversation: evidence,
      currentInvocationUnavailable,
      entries,
      requiredEntryIds: requiredEntryIds(
        selected,
        latestUserIndex,
        currentGroup,
        serialized
      ),
      selectedEntryIds: entries.map((entry) => entry.id),
      siblingResultsUnavailable: pendingSiblings,
    };
  }

  const separator = evidence ? CONVERSATION_SEPARATOR : "";
  const totalLength = marker.length + separator.length + evidence.length;

  if (totalLength > maxChars) {
    const prefix = safePrefix(CONTEXT_OMITTED, maxChars);

    return {
      conversation: prefix,
      currentInvocationUnavailable,
      entries: [],
      omissionNotice: prefix,
      requiredEntryIds: [],
      selectedEntryIds: [],
      siblingResultsUnavailable: pendingSiblings,
    };
  }

  return {
    conversation: `${marker}${separator}${evidence}`,
    currentInvocationUnavailable,
    entries,
    latestUserOmission,
    omissionNotice: marker,
    requiredEntryIds: requiredEntryIds(
      selected,
      latestUserIndex,
      currentGroup,
      serialized
    ),
    selectedEntryIds: entries.map((entry) => entry.id),
    siblingResultsUnavailable: pendingSiblings,
  };
};

export const selectWithinBudget = (
  input: SelectionInput
): FreshConversationSelection => {
  const { currentOmitted, latestUserOmission, selected } =
    requiredSelection(input);

  const protectedIndexes = new Set<number>();

  if (latestUserOmission && input.latestUserIndex !== -1) {
    protectedIndexes.add(input.latestUserIndex);
  }

  if (currentOmitted && input.currentGroup) {
    for (const index of input.currentGroup.indexes) {
      protectedIndexes.add(index);
    }
  }

  fillRecentGroups(selected, input.groups, input, protectedIndexes);

  return selectedResult(input, selected, currentOmitted, latestUserOmission);
};
