import { getKeybindings } from "@earendil-works/pi-tui";
import type {
  Component,
  Focusable,
  Input,
  KeybindingsManager,
  SettingItem,
  SettingsList,
} from "@earendil-works/pi-tui";

interface SettingsListPrivateFields {
  filteredItems: SettingItem[];
  searchInput?: Input;
  selectedIndex: number;
  submenuComponent?: Component | null;
}

type SettingsListWithPrivateFields = SettingsList & SettingsListPrivateFields;

/**
 * Contains the narrow compatibility access needed for pi-tui's SettingsList.
 * No other UI module should depend on its private fields.
 */
export class SettingsListAdapter {
  private readonly keybindings: KeybindingsManager;
  private readonly list: SettingsList;

  constructor(list: SettingsList, keybindings = getKeybindings()) {
    this.list = list;
    this.keybindings =
      "getKeys" in keybindings ? keybindings : getKeybindings();
  }

  invalidate(): void {
    this.list.invalidate();
  }

  render(width: number): string[] {
    return [...this.list.render(width)];
  }

  handleInput(keyData: string): void {
    this.list.handleInput(keyData);
  }

  /** Compatibility-only view for existing component integration seams. */
  get submenuComponent(): Component | null | undefined {
    return this.privateFields().submenuComponent;
  }

  setFocused(value: boolean): void {
    const fields = this.privateFields();
    // SAFETY: a SettingsList submenu component is registered only when focusable.
    const submenu = fields.submenuComponent as Focusable | undefined;

    if (submenu) {
      submenu.focused = value;
    }
  }

  setSelectedId(items: SettingItem[], selectedId: string): void {
    const selectedIndex = items.findIndex((item) => item.id === selectedId);

    if (selectedIndex !== -1) {
      this.privateFields().selectedIndex = selectedIndex;
    }
  }

  changeWithArrow(
    keyData: string,
    onChange: (id: string, value: string) => void
  ): boolean {
    let direction = 0;

    if (this.keybindings.matches(keyData, "tui.editor.cursorLeft")) {
      direction = -1;
    } else if (this.keybindings.matches(keyData, "tui.editor.cursorRight")) {
      direction = 1;
    }

    if (direction === 0) {
      return false;
    }

    const fields = this.privateFields();

    if (fields.submenuComponent || fields.searchInput?.getValue()) {
      return false;
    }

    const item = fields.filteredItems[fields.selectedIndex];

    if (!item?.values?.length) {
      return false;
    }

    const currentIndex = item.values.indexOf(item.currentValue);
    let nextIndex: number;

    if (currentIndex === -1) {
      nextIndex = direction > 0 ? 0 : item.values.length - 1;
    } else {
      nextIndex =
        (currentIndex + direction + item.values.length) % item.values.length;
    }

    const nextValue = item.values[nextIndex];

    if (nextValue === undefined) {
      return false;
    }

    item.currentValue = nextValue;
    onChange(item.id, nextValue);

    return true;
  }

  private privateFields(): SettingsListPrivateFields {
    // SAFETY: compatibility-only read of SettingsList's private layout fields.
    return this.list as SettingsListWithPrivateFields;
  }
}
