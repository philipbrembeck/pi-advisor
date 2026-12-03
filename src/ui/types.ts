import type {
  ClassifierApi,
  ClassifierContext,
  ClassifierModel,
  ClassifierResult,
  ModelsClassifierOptions,
} from "@earendil-works/pi-ai";
import type { Theme } from "@earendil-works/pi-coding-agent";
import type { KeybindingsManager } from "@earendil-works/pi-tui";

import type {
  AdvisorActivation,
  GateFailureMode,
  JevTransport,
  TrackedFileHandoffMode,
} from "../config/types.ts";
import type { GitContextLevel } from "../git.ts";
import type { JevClassifierKeySnapshot } from "../jev/classifier-key-store.ts";
import type { JevKeyStoreResult } from "../jev/key-store.ts";
import type {
  JevCredentials,
  JevEndpointTarget,
  JevTransportKind,
} from "../jev/transport.ts";

export interface RenderRequester {
  requestRender: () => void;
}

export interface SearchableModelSelectorOptions {
  allOptions: string[];
  currentOption?: string;
  keybindings: KeybindingsManager;
  multiSelect?: false;
  onCancel: () => void;
  onSelect: (value: string) => void;
  theme: Theme;
  title: string;
  tui: RenderRequester;
}

export interface SearchableModelMultiSelectorOptions extends Omit<
  SearchableModelSelectorOptions,
  "currentOption" | "multiSelect" | "onSelect"
> {
  currentOptions: string[];
  multiSelect: true;
  onSelect: (values: string[]) => void;
}

export interface ManualAdvisorRequest {
  gitContext: GitContextLevel;
  message?: string;
}

interface ManualAdvisorDialogUi extends RenderRequester {
  size?: () => { columns: number; rows: number };
  terminal?: { rows: number };
}

export interface ManualAdvisorDialogOptions {
  gitContext: GitContextLevel;
  initialMessage?: string;
  keybindings: KeybindingsManager;
  onCancel: () => void;
  onSubmit: (request: ManualAdvisorRequest) => void;
  theme: Theme;
  tui: ManualAdvisorDialogUi;
}

export type ManualAdvisorFocus = "editor" | "git" | "actions";

export interface ManualAdvisorDialogView {
  actionIndex: number;
  editorLines: string[];
  focusTarget: ManualAdvisorFocus;
  gitContext: GitContextLevel;
  gitIndex: number;
  gitLevels: GitContextLevel[];
  horizontalPadding: number;
  keyHints: {
    backTab: string;
    cancel: string;
    down: string;
    left: string;
    newline: string;
    right: string;
    submit: string;
    tab: string;
    up: string;
  };
  renderWidth: number;
  theme: Theme;
}

export interface ContextPreset {
  description: string;
  label: string;
  value: number;
}

export const FALLBACK_ADVISOR_MODEL_DISABLED = "Disabled (no fallback)";

export const EXECUTOR_FOLLOWS_SESSION_MODEL =
  "Current session model (no override)";

export interface AdvisorSettings {
  advisorActivation?: AdvisorActivation;
  advisorToolsEnabled?: boolean;
  agentsMdContext?: boolean;
  fallbackModel?: string;
  alwaysOn?: boolean;
  autoLoopGate?: boolean;
  blockOnBlocked?: boolean;
  logFeedback?: boolean;
  collapseResponses: boolean;
  completionGate: boolean;
  contextMaxChars: number;
  customRule?: string;
  disableSameModel?: boolean;
  effort?: string;
  failureGate: boolean;
  failureMode?: GateFailureMode;
  gitContext?: GitContextLevel;
  gitContextMaxChars?: number;
  herdrIntegration?: boolean;
  jevBaseUrl?: string;
  jevClassifier?: string;
  jevDigestMaxChars?: number;
  jevFilterEnabled?: boolean;
  jevFilterNoulMargin?: number;
  jevFilterOverrideWindow?: number;
  jevFilterSkipConfidence?: number;
  jevKeyProvider?: string;
  jevModel?: string;
  jevPricePerMtok?: number;
  jevTimeoutMs?: number;
  jevTransport?: JevTransport;
  jevTurnGateEveryTurns?: number;
  jevTurnGateNoulThreshold?: number;
  loopThreshold?: number;
  maxCallsPerSession?: number;
  modelWhitelist?: string[];
  outcomeLogging?: boolean;
  planGate: boolean;
  redactSecrets?: boolean;
  scoutEnabled?: boolean;
  scoutTimeoutMs?: number;
  sessionSummary?: boolean;
  showUsageDetails?: boolean;
  showUsageFooter?: boolean;
  simpleMode?: boolean;
  toolPolicies?: Record<string, "full" | "summary" | "exclude">;
  toolResultMaxBytes?: number;
  toolResultMaxLines?: number;
  trackedFileContent?: boolean;
  trackedFileHandoff?: TrackedFileHandoffMode;
  untrackedContent?: boolean;
}

/** @deprecated Split into JevFilterSelection and JevProviderSelection, which save separately. */
export interface JevSetupSelection {
  enabled: boolean;
  transport: JevTransport;
}

export interface JevFilterSelection {
  enabled: boolean;
}

export interface JevProviderSelection {
  baseUrl?: string;
  classifier?: string;
  keyProvider?: string;
  transport: JevTransport;
}

interface JevSetupResult {
  message?: string;
  ok: boolean;
}

export interface JevClassifierRegistryAccess {
  classify: (
    model: ClassifierModel<ClassifierApi>,
    context: ClassifierContext,
    options?: ModelsClassifierOptions
  ) => Promise<ClassifierResult>;
  findOfType: (
    type: "classifier",
    provider: string,
    modelId: string
  ) => ClassifierModel<ClassifierApi> | undefined;
  getAvailableOfType: (
    type: "classifier",
    provider?: string
  ) => Promise<readonly ClassifierModel<ClassifierApi>[]>;
  getProviderDisplayName: (provider: string) => string;
}

export interface JevSetupDeps {
  modelRegistry?: JevClassifierRegistryAccess;
  resolveClassifierKey?: () => Promise<JevClassifierKeySnapshot>;
  persistClassifierKey?: (
    key: string
  ) => Promise<{ ok: boolean; message: string }>;
  restoreClassifierKey?: (
    previous: JevClassifierKeySnapshot
  ) => Promise<boolean>;
  clearStoredKey?: (transport: JevTransportKind) => Promise<JevKeyStoreResult>;
  removePlaintextKey?: () => JevKeyStoreResult;
  resolveEndpoint?: (
    target: JevEndpointTarget
  ) => Promise<JevCredentials | undefined>;
  resolveTransport?: (
    transport?: JevTransportKind
  ) => Promise<JevCredentials | undefined>;
  verify?: (credentials: JevCredentials) => Promise<JevSetupResult>;
  writeKey?: (
    key: string,
    transport: JevTransportKind
  ) => Promise<JevKeyStoreResult>;
}

export interface AdvisorSettingsSelectorOptions {
  effortLevels: string[];
  initial: AdvisorSettings;
  keybindings?: KeybindingsManager;
  modelRefs?: string[];
  onCancel: () => void;
  onChange?: (settings: AdvisorSettings) => void;
  /** @deprecated Use onChange; retained for extensions embedding this component. */
  onSave?: (settings: AdvisorSettings) => void;
  presets: ContextPreset[];
  jevSetupDeps?: JevSetupDeps;
  onJevFilter?: (
    selection: JevFilterSelection,
    settings: AdvisorSettings
  ) => boolean;
  onJevProvider?: (
    selection: JevProviderSelection,
    settings: AdvisorSettings
  ) => boolean;
  /** @deprecated Use onJevFilter and onJevProvider; each is saved independently. */
  onJevSetup?: (
    selection: JevSetupSelection,
    settings: AdvisorSettings
  ) => boolean;
  theme: Theme;
  tui: RenderRequester;
}

export interface TextSettingSubmenuOptions {
  description: string;
  initial: string;
  onCancel: (value?: string) => void;
  onSubmit: (value: string) => { error?: string; value?: string };
  theme: Theme;
  title: string;
  tui: RenderRequester;
}
