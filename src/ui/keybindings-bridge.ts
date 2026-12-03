import {
  getKeybindings,
  KeybindingsManager,
  setKeybindings,
  TUI_KEYBINDINGS,
} from "@earendil-works/pi-tui";
import type {
  Keybinding,
  KeybindingsConfig,
  KeyId,
} from "@earendil-works/pi-tui";

type HostKeybindings = KeybindingsManager & {
  keysFor?: (action: string) => readonly KeyId[];
};

const KEY_LABELS = new Map<string, string>([
  ["alt", "Alt"],
  ["backspace", "Backspace"],
  ["ctrl", "Ctrl"],
  ["delete", "Delete"],
  ["down", "↓"],
  ["end", "End"],
  ["enter", "Enter"],
  ["escape", "Esc"],
  ["home", "Home"],
  ["left", "←"],
  ["pagedown", "PageDown"],
  ["pageup", "PageUp"],
  ["right", "→"],
  ["shift", "Shift"],
  ["space", "Space"],
  ["super", "Super"],
  ["tab", "Tab"],
  ["up", "↑"],
]);

const keyPartLabel = (part: string): string =>
  KEY_LABELS.get(part.toLowerCase()) ?? part.toUpperCase();

export const keybindingLabel = (
  keybindings: KeybindingsManager,
  action: Keybinding
): string => {
  const source = "getKeys" in keybindings ? keybindings : getKeybindings();
  const keys = source.getKeys(action);

  return keys.length
    ? keys.map((key) => key.split("+").map(keyPartLabel).join("+")).join("/")
    : "—";
};

export const interpolateKeyHints = (
  template: string,
  hints: Record<string, string>
): string => {
  let result = template;

  for (const [name, value] of Object.entries(hints)) {
    result = result.replaceAll(`{${name}}`, value);
  }

  return result;
};

export const adaptKeybindings = (
  host: KeybindingsManager
): KeybindingsManager => {
  const source: HostKeybindings = host;

  if (!source.keysFor) {
    return "getKeys" in source ? source : getKeybindings();
  }

  const bindings: KeybindingsConfig = {};

  for (const action of Object.keys(TUI_KEYBINDINGS)) {
    bindings[action] = [...source.keysFor(action)];
  }

  return new KeybindingsManager(TUI_KEYBINDINGS, bindings);
};

export const withKeybindings = <T>(
  keybindings: KeybindingsManager | undefined,
  run: () => T
): T => {
  if (!keybindings) {
    return run();
  }

  const previous = getKeybindings();
  setKeybindings(keybindings);

  try {
    return run();
  } finally {
    setKeybindings(previous);
  }
};
