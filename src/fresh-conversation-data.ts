import { contentParts, isRecordOf, isString } from "./content-utils.ts";
import type { JsonValue } from "./content-utils.ts";
import { textFrom } from "./conversation.ts";
import { callId } from "./fresh-conversation-index.ts";
import type { SerializedEntry } from "./fresh-conversation-index.ts";
import { redactSecrets } from "./redaction.ts";

export interface EntryGroup {
  indexes: number[];
}

const assistantGroupIndexes = (
  index: number,
  content: JsonValue,
  serialized: Map<number, SerializedEntry>,
  resultsByCall: Map<string, number[]>
) => {
  const ids: string[] = [];

  for (const part of contentParts(content)) {
    if (isRecordOf(part) && part.type === "toolCall") {
      const id = callId(part);

      if (id) {
        ids.push(id);
      }
    }
  }

  const indexes = [index];

  for (const id of ids) {
    for (const resultIndex of resultsByCall.get(id) ?? []) {
      if (resultIndex > index && serialized.has(resultIndex)) {
        indexes.push(resultIndex);
      }
    }
  }

  return [...new Set(indexes)].toSorted((left, right) => left - right);
};

export const groupFreshEntries = (
  source: unknown[],
  serialized: Map<number, SerializedEntry>,
  resultsByCall: Map<string, number[]>,
  callOwners: Map<string, { index: number }>
): EntryGroup[] => {
  const groups: EntryGroup[] = [];
  const assigned = new Set<number>();

  for (const [index, entry] of source.entries()) {
    if (
      !isRecordOf(entry) ||
      entry.type !== "message" ||
      !isRecordOf(entry.message)
    ) {
      if (serialized.has(index)) {
        groups.push({ indexes: [index] });
        assigned.add(index);
      }

      continue;
    }

    const { message } = entry;

    if (message.role === "toolResult") {
      continue;
    }

    const indexes =
      message.role === "assistant"
        ? assistantGroupIndexes(
            index,
            message.content,
            serialized,
            resultsByCall
          )
        : [index];

    const retained = indexes.filter((item) => serialized.has(item));

    if (retained.length) {
      groups.push({ indexes: retained });

      for (const item of retained) {
        assigned.add(item);
      }
    }
  }

  for (const index of serialized.keys()) {
    if (assigned.has(index)) {
      continue;
    }

    const entry = source[index];

    if (
      isRecordOf(entry) &&
      entry.type === "message" &&
      isRecordOf(entry.message) &&
      entry.message.role === "toolResult"
    ) {
      const id = entry.message.toolCallId;

      const owner = isString(id) ? callOwners.get(id) : undefined;

      if (owner && owner.index < index) {
        continue;
      }
    }

    groups.push({ indexes: [index] });
  }

  return groups.toSorted((left, right) => left.indexes[0] - right.indexes[0]);
};

export const latestTextUserIndex = (
  source: unknown[],
  serialized: Map<number, SerializedEntry>,
  redact: boolean
) =>
  source.findLastIndex((entry, index) => {
    if (
      !serialized.has(index) ||
      !isRecordOf(entry) ||
      entry.type !== "message" ||
      !isRecordOf(entry.message) ||
      entry.message.role !== "user"
    ) {
      return false;
    }

    const text = textFrom(entry.message.content);

    return Boolean((redact ? redactSecrets(text) : text).trim());
  });

export const pendingCallCount = (
  source: unknown[],
  currentAssistantIndex: number,
  resultsByCall: Map<string, number[]>
) => {
  const currentEntry = source[currentAssistantIndex];

  if (
    !isRecordOf(currentEntry) ||
    currentEntry.type !== "message" ||
    !isRecordOf(currentEntry.message)
  ) {
    return 0;
  }

  return contentParts(currentEntry.message.content).filter((part) => {
    if (!isRecordOf(part) || part.type !== "toolCall") {
      return false;
    }

    const id = callId(part);

    return (
      id !== undefined &&
      !(resultsByCall.get(id) ?? []).some(
        (index) => index > currentAssistantIndex
      )
    );
  }).length;
};

export const entriesLength = (
  indexes: Set<number>,
  entries: Map<number, SerializedEntry>
) => {
  let length = Math.max(0, indexes.size - 1) * 2;

  for (const index of indexes) {
    length += entries.get(index)?.text.length ?? 0;
  }

  return length;
};

export const orderedEntries = (
  indexes: Iterable<number>,
  entries: Map<number, SerializedEntry>
) =>
  [...indexes]
    .toSorted((left, right) => left - right)
    .flatMap((index) => {
      const entry = entries.get(index);

      return entry ? [entry] : [];
    });
