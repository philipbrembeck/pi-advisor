import type { EntryGroup } from "./fresh-conversation-data.ts";
import type { SerializedEntry } from "./fresh-conversation-index.ts";

export interface FreshConversationSelection {
  conversation: string;
  currentInvocationUnavailable: boolean;
  entries: SerializedEntry[];
  latestUserOmission?: string;
  omissionNotice?: string;
  requiredEntryIds: string[];
  selectedEntryIds: string[];
  siblingResultsUnavailable: boolean;
}

export const requiredEntryIds = (
  selected: Set<number>,
  latestUserIndex: number,
  currentGroup: EntryGroup | undefined,
  serialized: Map<number, SerializedEntry>
) => {
  const ids = new Set<string>();
  const latestUser = serialized.get(latestUserIndex);

  if (latestUser && selected.has(latestUserIndex)) {
    ids.add(latestUser.id);
  }

  if (
    currentGroup &&
    currentGroup.indexes.every((index) => selected.has(index))
  ) {
    for (const index of currentGroup.indexes) {
      const entry = serialized.get(index);

      if (entry) {
        ids.add(entry.id);
      }
    }
  }

  return [...ids];
};

export const completeSelection = (
  conversation: string,
  entries: SerializedEntry[],
  latestUserIndex: number,
  currentGroup: EntryGroup | undefined,
  serialized: Map<number, SerializedEntry>
): FreshConversationSelection => ({
  conversation,
  currentInvocationUnavailable: false,
  entries,
  requiredEntryIds: requiredEntryIds(
    new Set(serialized.keys()),
    latestUserIndex,
    currentGroup,
    serialized
  ),
  selectedEntryIds: entries.map((entry) => entry.id),
  siblingResultsUnavailable: false,
});
