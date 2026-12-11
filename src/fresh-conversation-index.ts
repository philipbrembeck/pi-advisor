import type { AdvisorToolPolicies } from "./config/types.ts";
import { contentParts, isRecordOf, isString } from "./content-utils.ts";
import type { RecordValue } from "./content-utils.ts";
import { conversationEntry } from "./conversation.ts";

export interface SerializedEntry {
  id: string;
  index: number;
  text: string;
}

export interface FreshEntryOptions {
  completedCallIds: Set<string>;
  currentAssistantIndex: number;
  describeImages: boolean;
  imageNonce: string;
  policies: AdvisorToolPolicies;
  redact: boolean;
  toolResultMaxBytes: number;
  toolResultMaxLines: number;
}

export const callId = (part: RecordValue) =>
  isString(part.id) ? part.id : undefined;

const pendingAdvisorArguments = (part: RecordValue): RecordValue => {
  const value = isRecordOf(part.arguments) ? part.arguments : {};
  const allowed: RecordValue = {};

  for (const key of ["gitContext", "question"]) {
    if (key in value) {
      allowed[key] = value[key];
    }
  }

  return allowed;
};

const serializeEntry = <Entry>(
  entry: Entry,
  index: number,
  options: FreshEntryOptions
) => {
  const {
    completedCallIds,
    currentAssistantIndex,
    describeImages,
    imageNonce,
    policies,
    redact,
    toolResultMaxBytes,
    toolResultMaxLines,
  } = options;

  if (
    index !== currentAssistantIndex ||
    !isRecordOf(entry) ||
    entry.type !== "message" ||
    !isRecordOf(entry.message) ||
    entry.message.role !== "assistant"
  ) {
    return conversationEntry(
      entry,
      toolResultMaxLines,
      toolResultMaxBytes,
      policies,
      redact,
      describeImages,
      imageNonce
    );
  }

  const { message } = entry;

  const content = contentParts(message.content).map((part) => {
    if (
      !isRecordOf(part) ||
      part.type !== "toolCall" ||
      part.name !== "ask_advisor"
    ) {
      return part;
    }

    const id = callId(part);

    return id && !completedCallIds.has(id)
      ? { ...part, arguments: pendingAdvisorArguments(part) }
      : part;
  });

  return conversationEntry(
    { type: "message", message: { content, role: "assistant" } },
    toolResultMaxLines,
    toolResultMaxBytes,
    policies,
    redact,
    describeImages,
    imageNonce
  );
};

export const indexFreshEntries = (source: unknown[]) => {
  const callOwners = new Map<string, { index: number; name: string }>();
  const resultsByCall = new Map<string, number[]>();

  for (const [index, entry] of source.entries()) {
    if (
      !isRecordOf(entry) ||
      entry.type !== "message" ||
      !isRecordOf(entry.message)
    ) {
      continue;
    }

    if (entry.message.role === "assistant") {
      for (const part of contentParts(entry.message.content)) {
        if (!isRecordOf(part) || part.type !== "toolCall") {
          continue;
        }

        const id = callId(part);

        if (id) {
          callOwners.set(id, {
            index,
            name: isString(part.name) ? part.name : "unknown",
          });
        }
      }
    } else if (
      entry.message.role === "toolResult" &&
      isString(entry.message.toolCallId)
    ) {
      const id = entry.message.toolCallId;
      const indexes = resultsByCall.get(id) ?? [];
      indexes.push(index);
      resultsByCall.set(id, indexes);
    }
  }

  const completedCallIds = new Set<string>();

  for (const [id, indexes] of resultsByCall) {
    const owner = callOwners.get(id);

    if (owner && indexes.some((index) => index > owner.index)) {
      completedCallIds.add(id);
    }
  }

  return { callOwners, completedCallIds, resultsByCall };
};

export const serializeFreshEntries = (
  source: unknown[],
  options: FreshEntryOptions,
  callOwners: Map<string, { index: number }>
) => {
  const serialized = new Map<number, SerializedEntry>();
  let orphanResults = 0;

  for (const [index, entry] of source.entries()) {
    const text = serializeEntry(entry, index, options);

    if (text !== undefined) {
      serialized.set(index, {
        id: isRecordOf(entry) && isString(entry.id) ? entry.id : String(index),
        index,
        text,
      });
    }

    if (
      isRecordOf(entry) &&
      entry.type === "message" &&
      isRecordOf(entry.message) &&
      entry.message.role === "toolResult"
    ) {
      const id = entry.message.toolCallId;
      const owner = isString(id) ? callOwners.get(id) : undefined;

      if ((!owner || owner.index >= index) && serialized.delete(index)) {
        orphanResults += 1;
      }
    }
  }

  return { orphanResults, serialized };
};
