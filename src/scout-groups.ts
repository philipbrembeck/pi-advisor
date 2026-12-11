import type { AdvisorToolPolicies } from "./config/types.ts";
import {
  byteLength,
  contentParts,
  isRecord,
  isString,
} from "./content-utils.ts";
import type { RecordValue } from "./content-utils.ts";
import { conversationEntry } from "./conversation.ts";
import type { FreshConversationSelection } from "./fresh-conversation.ts";
import { createScoutContextGroup as createGroup } from "./scout-group-serialization.ts";
import { invalid, toolCallId, toolCalls } from "./scout-protocol.ts";
import type {
  InvalidProtocolResult,
  ScoutContextGroup,
} from "./scout-types.ts";

export { groupWire, groupWireBytes } from "./scout-group-serialization.ts";

export interface GroupPass {
  groups: ScoutContextGroup[];
  ok: true;
  protocolOmittedBytes: number;
  protocolOmittedCount: number;
}

const pendingAdvisorArguments = (part: RecordValue): RecordValue => {
  const value = isRecord(part.arguments) ? part.arguments : {};
  const allowed: RecordValue = {};

  for (const key of ["gitContext", "question"]) {
    if (key in value) {
      allowed[key] = value[key];
    }
  }

  return allowed;
};

const pendingInvocationDisclosure = (
  entry: RecordValue,
  invocationId: string,
  toolResultMaxLines: number,
  toolResultMaxBytes: number,
  policies: AdvisorToolPolicies,
  redact: boolean,
  imageNonce: string,
  disclosed: string
) => {
  if (!isRecord(entry.message)) {
    return disclosed;
  }

  const message: RecordValue = entry.message;

  const content = contentParts(message.content).map((part) => {
    if (
      !isRecord(part) ||
      part.type !== "toolCall" ||
      toolCallId(part) !== invocationId ||
      part.name !== "ask_advisor"
    ) {
      return part;
    }

    return { ...part, arguments: pendingAdvisorArguments(part) };
  });

  return conversationEntry(
    { ...entry, message: { ...message, content } },
    toolResultMaxLines,
    toolResultMaxBytes,
    policies,
    redact,
    true,
    imageNonce
  );
};

export interface DisclosureCaps {
  currentInvocationId?: string;
  imageNonce: string;
  policies: AdvisorToolPolicies;
  redact: boolean;
  toolResultMaxBytes: number;
  toolResultMaxLines: number;
}

type ToolExchangeOutcome =
  | { kind: "group"; group: ScoutContextGroup }
  | { kind: "omitted"; bytes: number }
  | { kind: "invalid"; message: string };

const adjacentResultMismatch = (
  immediate: RecordValue | undefined,
  index: number,
  callIds: string[],
  callOwners: Map<string, { index: number; name: string }>
): string | undefined => {
  if (
    immediate?.type === "message" &&
    isRecord(immediate.message) &&
    immediate.message.role === "toolResult" &&
    isString(immediate.message.toolCallId) &&
    !callIds.includes(immediate.message.toolCallId) &&
    !callOwners.has(immediate.message.toolCallId)
  ) {
    return `Tool result at context entry ${index + 1} does not match its adjacent assistant group.`;
  }

  return undefined;
};

const collectResults = (
  calls: RecordValue[],
  callIds: string[],
  index: number,
  resultsByCall: Map<string, { entry: RecordValue; index: number }[]>,
  consumedResultIndexes: Set<number>,
  caps: DisclosureCaps,
  missing: Set<string>,
  resultParts: string[],
  resultEntryIds: string[],
  resultConstituents: {
    content: string;
    entryId: string;
    originalIndex: number;
  }[]
): string | undefined => {
  for (const [callIndex, callId] of callIds.entries()) {
    const resultMatch = resultsByCall.get(callId)?.[0];

    if (!resultMatch) {
      missing.add(callId);
      continue;
    }

    if (resultMatch.index <= index) {
      return `Tool result at context entry ${resultMatch.index} precedes its assistant call.`;
    }

    const resultMessage = resultMatch.entry.message;
    const call = calls[callIndex];
    const expectedName = isString(call.name) ? call.name : "unknown";

    if (!isRecord(resultMessage) || resultMessage.toolName !== expectedName) {
      return `Tool result at context entry ${resultMatch.index} conflicts with call ${callId}.`;
    }

    consumedResultIndexes.add(resultMatch.index);

    const resultText = conversationEntry(
      resultMatch.entry,
      caps.toolResultMaxLines,
      caps.toolResultMaxBytes,
      caps.policies,
      caps.redact,
      true,
      caps.imageNonce
    );

    if (resultText) {
      resultParts.push(resultText);
      resultConstituents.push({
        content: resultText,
        entryId: isString(resultMatch.entry.id)
          ? resultMatch.entry.id
          : String(resultMatch.index),
        originalIndex: resultMatch.index,
      });
    }

    resultEntryIds.push(
      isString(resultMatch.entry.id)
        ? resultMatch.entry.id
        : String(resultMatch.index)
    );
  }

  return undefined;
};

const missingOutcome = (
  entry: RecordValue,
  index: number,
  entryId: string,
  disclosed: string,
  callIds: string[],
  missing: Set<string>,
  resultParts: string[],
  resultEntryIds: string[],
  resultConstituents: {
    content: string;
    entryId: string;
    originalIndex: number;
  }[],
  caps: DisclosureCaps
): ToolExchangeOutcome => {
  const { currentInvocationId } = caps;

  const pendingCurrentInvocation =
    currentInvocationId !== undefined &&
    missing.size === 1 &&
    missing.has(currentInvocationId) &&
    callIds.includes(currentInvocationId);

  if (!pendingCurrentInvocation) {
    return {
      bytes: byteLength([disclosed, ...resultParts].join("\n\n")),
      kind: "omitted",
    };
  }

  const pendingDisclosed = pendingInvocationDisclosure(
    entry,
    currentInvocationId,
    caps.toolResultMaxLines,
    caps.toolResultMaxBytes,
    caps.policies,
    caps.redact,
    caps.imageNonce,
    disclosed
  );

  return {
    group: {
      ...createGroup(
        index,
        [entryId, ...resultEntryIds],
        "pending-invocation",
        [pendingDisclosed ?? disclosed, ...resultParts].join("\n\n"),
        true
      ),
      constituents: [
        {
          content: pendingDisclosed ?? disclosed,
          entryId,
          originalIndex: index,
        },
        ...resultConstituents,
      ],
    },
    kind: "group",
  };
};

/** Groups an assistant message with its tool calls and matched results into
 * one indivisible tool-exchange (or pending-invocation) group. */
const toolExchangeGroup = (
  entry: RecordValue,
  message: RecordValue,
  index: number,
  entryId: string,
  disclosed: string,
  immediate: RecordValue | undefined,
  indexed: {
    callOwners: Map<string, { index: number; name: string }>;
    resultsByCall: Map<string, { entry: RecordValue; index: number }[]>;
  },
  consumedResultIndexes: Set<number>,
  caps: DisclosureCaps
): ToolExchangeOutcome => {
  const calls = toolCalls(message);
  const callIds = calls.map(toolCallId).filter(isString);

  const adjacentFailure = adjacentResultMismatch(
    immediate,
    index,
    callIds,
    indexed.callOwners
  );

  if (adjacentFailure) {
    return { kind: "invalid", message: adjacentFailure };
  }

  const missing = new Set<string>();
  const resultParts: string[] = [];
  const resultEntryIds: string[] = [];

  const resultConstituents: {
    content: string;
    entryId: string;
    originalIndex: number;
  }[] = [];

  const matchFailure = collectResults(
    calls,
    callIds,
    index,
    indexed.resultsByCall,
    consumedResultIndexes,
    caps,
    missing,
    resultParts,
    resultEntryIds,
    resultConstituents
  );

  if (matchFailure) {
    return { kind: "invalid", message: matchFailure };
  }

  if (missing.size > 0) {
    return missingOutcome(
      entry,
      index,
      entryId,
      disclosed,
      callIds,
      missing,
      resultParts,
      resultEntryIds,
      resultConstituents,
      caps
    );
  }

  return {
    group: {
      ...createGroup(
        index,
        [entryId, ...resultEntryIds],
        "tool-exchange",
        [disclosed, ...resultParts].join("\n\n"),
        false
      ),
      constituents: [
        { content: disclosed, entryId, originalIndex: index },
        ...resultConstituents,
      ],
    },
    kind: "group",
  };
};

const ownerOf = (
  message: RecordValue,
  callOwners: Map<string, { index: number; name: string }>
) =>
  isString(message.toolCallId) ? callOwners.get(message.toolCallId) : undefined;

const contentPartsOf = (message: RecordValue) =>
  Array.isArray(message.content) ? message.content : [];

const hasCalls = (message: RecordValue) =>
  contentPartsOf(message).some(
    (part) => isRecord(part) && part.type === "toolCall"
  );

type EntryOutcome =
  | { kind: "group"; group: ScoutContextGroup }
  | { kind: "omitted"; bytes: number }
  | { kind: "invalid"; message: string }
  | { kind: "skipped" };

const toolResultOutcome = (
  message: RecordValue,
  index: number,
  disclosed: string,
  callOwners: Map<string, { index: number; name: string }>,
  consumedResultIndexes: Set<number>
): EntryOutcome => {
  if (consumedResultIndexes.has(index)) {
    return { kind: "skipped" };
  }

  if (ownerOf(message, callOwners)) {
    return {
      kind: "invalid",
      message: `Tool result at context entry ${index} precedes or conflicts with its retained call.`,
    };
  }

  // Retained results without their call are unavailable optional evidence
  // and are never offered to Scout.
  return { bytes: byteLength(disclosed), kind: "omitted" };
};

const groupForEntry = (
  entry: RecordValue,
  index: number,
  disclosed: string,
  immediate: RecordValue | undefined,
  indexed: {
    callOwners: Map<string, { index: number; name: string }>;
    latestUserIndex: number;
    resultsByCall: Map<string, { entry: RecordValue; index: number }[]>;
  },
  consumedResultIndexes: Set<number>,
  caps: DisclosureCaps
): EntryOutcome => {
  const entryId = isString(entry.id) ? entry.id : String(index);

  if (entry.type !== "message" || !isRecord(entry.message)) {
    return {
      group: createGroup(index, [entryId], "compaction", disclosed, false),
      kind: "group",
    };
  }

  const { message } = entry;

  if (message.role === "user") {
    return {
      group: createGroup(
        index,
        [entryId],
        "user",
        disclosed,
        index === indexed.latestUserIndex
      ),
      kind: "group",
    };
  }

  if (message.role === "toolResult") {
    return toolResultOutcome(
      message,
      index,
      disclosed,
      indexed.callOwners,
      consumedResultIndexes
    );
  }

  if (message.role !== "assistant") {
    return { kind: "skipped" };
  }

  if (!hasCalls(message)) {
    return {
      group: createGroup(index, [entryId], "assistant", disclosed, false),
      kind: "group",
    };
  }

  return toolExchangeGroup(
    entry,
    message,
    index,
    entryId,
    disclosed,
    immediate,
    indexed,
    consumedResultIndexes,
    caps
  );
};

const addExchangeInterveningEntries = (
  group: ScoutContextGroup,
  entries: unknown[],
  selectedTexts: Map<number, string>,
  selectedIndexes: Set<number> | undefined,
  caps: DisclosureCaps,
  absorbedIndexes: Set<number>
) => {
  const constituents = group.constituents ?? [];

  if (!constituents.length) {
    return group;
  }

  const first = Math.min(...constituents.map((item) => item.originalIndex));
  const last = Math.max(...constituents.map((item) => item.originalIndex));
  const included = new Set(constituents.map((item) => item.originalIndex));

  for (let index = first + 1; index < last; index += 1) {
    if (
      included.has(index) ||
      (selectedIndexes && !selectedIndexes.has(index))
    ) {
      continue;
    }

    const entry = entries[index];

    const content =
      selectedTexts.get(index) ??
      conversationEntry(
        entry,
        caps.toolResultMaxLines,
        caps.toolResultMaxBytes,
        caps.policies,
        caps.redact,
        true,
        caps.imageNonce
      );

    if (!content) {
      continue;
    }

    const entryId =
      isRecord(entry) && isString(entry.id) ? entry.id : String(index);

    constituents.push({ content, entryId, originalIndex: index });
    included.add(index);
    absorbedIndexes.add(index);
  }

  const ordered = constituents.toSorted(
    (left, right) => left.originalIndex - right.originalIndex
  );

  const joined = ordered.map((item) => item.content).join("\n\n");

  return {
    ...group,
    bytes: byteLength(joined),
    constituents: ordered,
    content: joined,
    entryIds: [...new Set(ordered.map((item) => item.entryId))],
  };
};

const markRequiredGroups = (
  group: ScoutContextGroup,
  selection: FreshConversationSelection | undefined
) => {
  if (!selection) {
    return group;
  }

  const requiredIds = new Set(selection.requiredEntryIds);

  const required =
    group.kind === "omission" ||
    (group.entryIds ?? []).some((id) => requiredIds.has(id));

  return { ...group, required };
};

export const buildGroups = (
  entries: unknown[],
  indexed: {
    callOwners: Map<string, { index: number; name: string }>;
    latestUserIndex: number;
    resultsByCall: Map<string, { entry: RecordValue; index: number }[]>;
  },
  caps: DisclosureCaps & {
    maxGroupBytes: number;
  },
  freshSelection?: FreshConversationSelection
): GroupPass | InvalidProtocolResult => {
  const groups: ScoutContextGroup[] = [];
  const consumedResultIndexes = new Set<number>();

  const selectedTexts = freshSelection
    ? new Map(
        freshSelection.entries.map(
          (entry) => [entry.index, entry.text] as const
        )
      )
    : new Map<number, string>();

  const selectedIndexes = freshSelection
    ? new Set(freshSelection.entries.map((entry) => entry.index))
    : undefined;

  const absorbedIndexes = new Set<number>();
  let protocolOmittedBytes = 0;
  let protocolOmittedCount = 0;

  if (freshSelection?.omissionNotice) {
    groups.push(
      createGroup(
        -1,
        ["context-omission"],
        "omission",
        freshSelection.omissionNotice,
        true
      )
    );
  }

  for (let index = 0; index < entries.length; index += 1) {
    if (
      absorbedIndexes.has(index) ||
      (selectedIndexes && !selectedIndexes.has(index))
    ) {
      continue;
    }

    const entry = entries[index];

    if (!isRecord(entry)) {
      continue;
    }

    const disclosed =
      selectedTexts.get(index) ??
      conversationEntry(
        entry,
        caps.toolResultMaxLines,
        caps.toolResultMaxBytes,
        caps.policies,
        caps.redact,
        true,
        caps.imageNonce
      );

    if (!disclosed) {
      continue;
    }

    const next = entries[index + 1];
    const immediate = isRecord(next) ? next : undefined;

    const outcome = groupForEntry(
      entry,
      index,
      disclosed,
      immediate,
      indexed,
      consumedResultIndexes,
      caps
    );

    if (outcome.kind === "invalid") {
      return invalid(outcome.message);
    }

    if (outcome.kind === "omitted") {
      protocolOmittedCount += 1;
      protocolOmittedBytes += outcome.bytes;
    } else if (outcome.kind === "group") {
      let { group } = outcome;

      if (
        group.kind === "tool-exchange" ||
        group.kind === "pending-invocation"
      ) {
        group = addExchangeInterveningEntries(
          group,
          entries,
          selectedTexts,
          selectedIndexes,
          caps,
          absorbedIndexes
        );
      }

      groups.push(markRequiredGroups(group, freshSelection));
    }
  }

  return {
    groups,
    ok: true,
    protocolOmittedBytes,
    protocolOmittedCount,
  };
};

/** Final pass: selects groups within the transport and conversation budgets,
 * keeping every required group. */
