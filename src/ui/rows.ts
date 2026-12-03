import type {
  Component,
  KeybindingsManager,
  TuiMouseEvent,
  TuiMouseEventResult,
} from "@earendil-works/pi-tui";

import { withKeybindings } from "./keybindings-bridge.ts";

export interface RowsView extends Component {
  dispose?: () => void;
  focused?: boolean;
  isTranscriptBlockCompact?: () => boolean;
}

const componentsByRows = new WeakMap<RowsView, RowsView>();

const isFocusable = (
  component: RowsView
): component is RowsView & { focused: boolean } =>
  component.focused !== undefined;

export const rowsFromComponent = (
  component: RowsView,
  {
    focused = false,
    keybindings,
  }: { focused?: boolean; keybindings?: KeybindingsManager } = {}
): RowsView => {
  const focusable = isFocusable(component) ? component : undefined;

  if (focused && focusable) {
    focusable.focused = true;
  }

  const rows: RowsView = {
    invalidate: () =>
      withKeybindings(keybindings, () => component.invalidate()),
    render: (width) =>
      withKeybindings(keybindings, () => [...component.render(width)]),
  };

  if (component.handleInput) {
    rows.handleInput = (data) =>
      withKeybindings(keybindings, () => component.handleInput?.(data));
  }

  if (component.handleMouse) {
    rows.handleMouse = (
      event: TuiMouseEvent
    ): TuiMouseEventResult | undefined =>
      withKeybindings(keybindings, () => component.handleMouse?.(event));
  }

  if (component.dispose) {
    rows.dispose = () => component.dispose?.();
  }

  if (component.isTranscriptBlockCompact) {
    rows.isTranscriptBlockCompact = () =>
      component.isTranscriptBlockCompact?.() ?? false;
  }

  if (focusable) {
    Object.defineProperty(rows, "focused", {
      enumerable: true,
      get: () => focusable.focused,
      set: (value: boolean) => {
        focusable.focused = value;
      },
    });
  }

  componentsByRows.set(rows, component);

  return rows;
};

export const componentForRows = (rows: RowsView): RowsView =>
  componentsByRows.get(rows) ?? rows;
