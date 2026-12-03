import type { ClassifierModel } from "@earendil-works/pi-ai";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { Input } from "@earendil-works/pi-tui";
import type {
  Component,
  Focusable,
  KeybindingsManager,
} from "@earendil-works/pi-tui";

import { JEV_API_KEY_CLASSIFIER } from "../config/types.ts";
import { t } from "../i18n.ts";
import {
  disableJevClassifierKeyForRuntime,
  enableJevClassifierKeyForRuntime,
  readJevClassifierKey,
  restoreJevClassifierKey,
  writeJevClassifierKey,
} from "../jev/classifier-key-store.ts";
import type { JevClassifierKeySnapshot } from "../jev/classifier-key-store.ts";
import { classifyWithJev } from "../jev/classifier.ts";
import { nativeScreeningQuestions } from "../jev/questions.ts";
import { interpolateKeyHints, keybindingLabel } from "./keybindings-bridge.ts";
import { MaskedInput } from "./masked-input.ts";
import type {
  JevClassifierRegistryAccess,
  JevProviderSelection,
  RenderRequester,
} from "./types.ts";

interface Options {
  currentValue: string;
  done: (value?: string) => void;
  keybindings: KeybindingsManager;
  modelRegistry?: JevClassifierRegistryAccess;
  onSelection?: (selection: JevProviderSelection) => boolean;
  resolveStoredKey?: () => Promise<JevClassifierKeySnapshot>;
  persistKey?: (key: string) => Promise<{ ok: boolean; message: string }>;
  restoreKey?: (previous: JevClassifierKeySnapshot) => Promise<boolean>;
  theme: Theme;
  tui: RenderRequester;
}

interface Choice {
  action: "classifier" | "use-key" | "replace-key";
  label: string;
  model?: ClassifierModel<string>;
  ref: string;
}

export class JevClassifierSubmenu implements Component, Focusable {
  private readonly options: Options;
  private readonly search = new Input();
  private readonly loaded = Promise.withResolvers<boolean>();
  private keyInput: MaskedInput | undefined;
  private choices: Choice[] = [];
  private filtered: Choice[] = [];
  private selectedIndex = 0;
  private mode: "loading" | "list" | "key" | "verifying" = "loading";
  private notice: string | undefined;
  private failClosedKeyMode = false;
  private _focused = true;

  constructor(options: Options) {
    this.options = options;
    this.search.focused = true;
    void this.loadChoices();
  }

  get focused(): boolean {
    return this._focused;
  }
  set focused(value: boolean) {
    this._focused = value;
    this.search.focused = value;
  }
  invalidate(): void {
    this.search.invalidate();
  }
  render(width: number): string[] {
    const { theme } = this.options;
    const border = theme.fg("border", "─".repeat(Math.max(1, width)));

    if (this.mode === "key") {
      return [
        border,
        theme.fg(
          "accent",
          theme.bold(t("jevSubmenu.apiKeyTitle", "Jev API Key"))
        ),
        "",
        this.notice ??
          t("jevSubmenu.enterNewKey", "Enter a new TypeSafe Jev API key:"),
        `  ${this.keyInput?.render(Math.max(1, width - 4))[0] ?? ""}`,
        "",
        this.failClosedKeyMode
          ? t(
              "jevSubmenu.keyRestoreFailed",
              "Key restore failed. Re-enter and verify a valid Jev key."
            )
          : interpolateKeyHints(
              t(
                "jevSubmenu.keyEntryHint",
                "{submit} to verify · {cancel} to cancel"
              ),
              {
                cancel: keybindingLabel(
                  this.options.keybindings,
                  "tui.select.cancel"
                ),
                submit: keybindingLabel(
                  this.options.keybindings,
                  "tui.input.submit"
                ),
              }
            ),
        border,
      ];
    }

    const query = this.search.getValue().trim().toLowerCase();

    const filteredChoices = this.choices.filter((choice) =>
      choice.label.toLowerCase().includes(query)
    );

    this.filtered = filteredChoices;

    const rows = this.filtered.map(
      (choice, index) =>
        `${index === this.selectedIndex ? "›" : " "} ${choice.label}`
    );

    return [
      border,
      theme.fg(
        "accent",
        theme.bold(t("jevSubmenu.classifierTitle", "Jev classifier"))
      ),
      "",
      this.mode === "loading"
        ? t("jevSubmenu.loading", "Loading Pi classifier catalog…")
        : `${t("jevSubmenu.searchLabel", "Search:")} ${
            this.search.render(Math.max(1, width - 10))[0]
          }`,
      ...(this.notice ? [this.notice] : []),
      ...rows.slice(0, 10),
      "",
      interpolateKeyHints(
        t(
          "jevSubmenu.listHint",
          "{up}/{down} move · {select} select · {cancel} cancel"
        ),
        {
          cancel: keybindingLabel(
            this.options.keybindings,
            "tui.select.cancel"
          ),
          down: keybindingLabel(this.options.keybindings, "tui.select.down"),
          select: keybindingLabel(
            this.options.keybindings,
            "tui.select.confirm"
          ),
          up: keybindingLabel(this.options.keybindings, "tui.select.up"),
        }
      ),
      border,
    ];
  }

  handleInput(data: string): void {
    if (this.mode === "key") {
      this.keyInput?.handleInput(data);

      this.options.tui.requestRender();

      return;
    }

    if (this.mode !== "list") {
      return;
    }

    if (this.options.keybindings.matches(data, "tui.select.down")) {
      if (this.selectedIndex + 1 < this.filtered.length) {
        this.selectedIndex += 1;
      }
    } else if (this.options.keybindings.matches(data, "tui.select.up")) {
      this.selectedIndex = Math.max(0, this.selectedIndex - 1);
    } else if (this.options.keybindings.matches(data, "tui.select.cancel")) {
      this.options.done();

      return;
    } else if (this.options.keybindings.matches(data, "tui.select.confirm")) {
      const selected = this.filtered[this.selectedIndex];

      if (selected) {
        void this.choose(selected);
      }
    } else {
      this.search.handleInput(data);
      this.selectedIndex = 0;
    }

    this.options.tui.requestRender();
  }

  private async loadChoices() {
    try {
      if (!this.options.modelRegistry) {
        throw new Error(
          t(
            "jevSubmenu.registryUnavailable",
            "Pi classifier registry is unavailable."
          )
        );
      }

      const models =
        await this.options.modelRegistry.getAvailableOfType("classifier");

      this.choices = (models ?? []).map((model: ClassifierModel<string>) => ({
        action: "classifier" as const,
        label: `${this.options.modelRegistry?.getProviderDisplayName(model.provider) ?? model.provider} / ${model.id} (${JevClassifierSubmenu.rates(model)})`,
        model,
        ref: `${model.provider}/${model.id}`,
      }));

      const stored = await (
        this.options.resolveStoredKey ?? readJevClassifierKey
      )();

      if (stored.key) {
        this.choices.push(
          {
            action: "use-key",
            label: t("jevSubmenu.useStoredKey", "Jev API Key (use stored key)"),
            ref: JEV_API_KEY_CLASSIFIER,
          },
          {
            action: "replace-key",
            label: t("jevSubmenu.replaceKey", "Replace Jev API Key…"),
            ref: JEV_API_KEY_CLASSIFIER,
          }
        );
      } else {
        this.choices.push({
          action: "replace-key",
          label: t(
            "jevSubmenu.enterKeyChoice",
            "Jev API Key… (enter TypeSafe key)"
          ),
          ref: JEV_API_KEY_CLASSIFIER,
        });
      }

      this.mode = "list";
      this.loaded.resolve(true);
      this.notice =
        this.options.currentValue &&
        this.options.currentValue !== "Choose classifier"
          ? `${t("jevSubmenu.currentPrefix", "Current:")} ${
              this.options.currentValue
            }`
          : undefined;
    } catch (error) {
      this.mode = "list";
      this.loaded.resolve(false);
      this.notice = `${t(
        "jevSubmenu.loadFailedPrefix",
        "Could not load classifiers:"
      )} ${
        error instanceof Error
          ? error.message
          : t("jevSetup.unknownError", "unknown error")
      }${t("jevSubmenu.loadFailedSuffix", ". Retry /advisor-settings.")}`;
    }

    this.options.tui.requestRender();
  }

  whenLoaded() {
    return this.loaded.promise;
  }

  private static rates(model: ClassifierModel<string>) {
    const rates = model.cost;

    return rates.input === 0 && rates.output === 0
      ? t("jevSubmenu.ratesFree", "$0/M tokens")
      : `$${rates.input}/$${rates.output} ${t(
          "jevSubmenu.perMtok",
          "per Mtok"
        )}`;
  }

  private async choose(choice: Choice) {
    if (choice.action === "use-key") {
      const stored = await (
        this.options.resolveStoredKey ?? readJevClassifierKey
      )();

      if (stored.key) {
        await this.verifyStoredKey(stored.key);
      } else {
        this.openKeyEntry();
      }

      return;
    }

    if (choice.action === "replace-key") {
      this.openKeyEntry();

      return;
    }

    if (!choice.model) {
      return;
    }

    this.mode = "verifying";
    this.notice = `${t("jevSubmenu.verifying", "Verifying")} ${choice.ref}…`;
    this.options.tui.requestRender();

    try {
      await this.verify(choice.model);
      const saved = this.save({ classifier: choice.ref, transport: "auto" });

      if (!saved) {
        this.mode = "list";
        this.notice = t(
          "jevSubmenu.verifiedNotSaved",
          "Verified, but settings could not be saved."
        );
      }
    } catch (error) {
      this.notice = `${t(
        "jevSubmenu.verifyFailedFor",
        "Verification failed for"
      )} ${choice.ref}: ${
        error instanceof Error
          ? error.message
          : t("jevSubmenu.providerError", "provider error")
      }`;
      this.mode = "list";
    }

    this.options.tui.requestRender();
  }

  private async verify(model: ClassifierModel<string>, apiKey?: string) {
    if (!this.options.modelRegistry) {
      throw new Error(
        t(
          "jevSubmenu.registryUnavailable",
          "Pi classifier registry is unavailable."
        )
      );
    }

    const state = {
      recent_conversation: "Classifier verification check.",
      role: "executor",
    };

    const result = await classifyWithJev(
      { modelRegistry: this.options.modelRegistry, signal: undefined },
      `${model.provider}/${model.id}`,
      state,
      nativeScreeningQuestions,
      { apiKey }
    );

    if (!result.answers.self_answerable || !result.answers.stakes) {
      throw new Error(
        t(
          "jevSubmenu.incompleteResult",
          "Classifier returned an incomplete verification result."
        )
      );
    }
  }

  private async verifyKey() {
    const candidate = this.keyInput?.getValue().trim() ?? "";
    this.keyInput?.setValue("");

    if (!candidate) {
      this.notice = t("jevSubmenu.emptyKey", "Enter a non-empty Jev API key.");
      this.options.tui.requestRender();

      return;
    }

    const model = this.options.modelRegistry?.findOfType(
      "classifier",
      "typesafe",
      "jev-latest"
    );

    if (!model) {
      this.notice = t(
        "jevSubmenu.classifierMissing",
        "TypeSafe Jev classifier is not present in Pi's catalog."
      );
      this.options.tui.requestRender();

      return;
    }

    const previous = await (
      this.options.resolveStoredKey ?? readJevClassifierKey
    )();

    if (previous.failed) {
      this.mode = "list";
      this.notice = t(
        "jevSubmenu.keyStateUnreadable",
        "Could not read the stored Jev API Key state; nothing was changed. Try again later."
      );
      this.options.tui.requestRender();

      return;
    }

    this.mode = "verifying";
    this.notice = t("jevSubmenu.verifyingKey", "Verifying Jev API Key…");
    this.options.tui.requestRender();

    try {
      await this.verify(model, candidate);

      const stored = await (this.options.persistKey ?? writeJevClassifierKey)(
        candidate
      );

      if (!stored.ok) {
        throw new Error(stored.message);
      }

      enableJevClassifierKeyForRuntime();

      if (
        !this.save({ classifier: JEV_API_KEY_CLASSIFIER, transport: "auto" })
      ) {
        if (!(await this.restorePreviousKey(previous))) {
          this.failClosedKeyMode = true;
          disableJevClassifierKeyForRuntime();
          throw new Error(
            t(
              "jevSubmenu.saveFailedNoRestore",
              "Settings save failed and the previous key could not be restored. Re-enter and verify a valid Jev key before continuing."
            )
          );
        }

        throw new Error(
          t(
            "jevSubmenu.saveFailedRestored",
            "Could not save Jev classifier settings; existing key was restored."
          )
        );
      }

      this.mode = "list";
      this.notice = t(
        "jevSubmenu.keyVerifiedSaved",
        "Jev API Key verified and saved securely."
      );
    } catch (error) {
      this.mode = "key";
      this.notice = `${t(
        "jevSubmenu.verificationFailedPrefix",
        "Verification failed:"
      )} ${
        error instanceof Error
          ? error.message
          : t("jevSubmenu.providerError", "provider error")
      }`;
    }

    this.options.tui.requestRender();
  }

  private openKeyEntry() {
    this.mode = "key";
    this.keyInput = new MaskedInput({
      onEscape: () => {
        this.mode = "list";
        this.keyInput?.setValue("");
        this.options.tui.requestRender();
      },
      onSubmit: () => this.handleKeySubmit(),
      placeholder: t("jevSubmenu.keyPlaceholder", "TypeSafe Jev API key"),
    });
  }

  private restorePreviousKey(
    previous: JevClassifierKeySnapshot
  ): Promise<boolean> {
    if (this.options.restoreKey) {
      return this.options.restoreKey(previous);
    }

    return restoreJevClassifierKey(previous);
  }

  private async verifyStoredKey(key: string) {
    const model = this.options.modelRegistry?.findOfType(
      "classifier",
      "typesafe",
      "jev-latest"
    );

    if (!model) {
      this.notice = t(
        "jevSubmenu.classifierMissing",
        "TypeSafe Jev classifier is not present in Pi's catalog."
      );
      this.options.tui.requestRender();

      return;
    }

    this.mode = "verifying";
    this.notice = t(
      "jevSubmenu.verifyingStoredKey",
      "Verifying stored Jev API Key…"
    );
    this.options.tui.requestRender();

    try {
      await this.verify(model, key);

      if (
        !this.save({ classifier: JEV_API_KEY_CLASSIFIER, transport: "auto" })
      ) {
        throw new Error(
          t(
            "jevSubmenu.selectionNotSaved",
            "Could not save the Jev classifier selection."
          )
        );
      }

      this.notice = t(
        "jevSubmenu.storedKeyVerified",
        "Stored Jev API Key verified."
      );
    } catch (error) {
      this.mode = "list";
      this.notice = `${t(
        "jevSubmenu.verificationFailedPrefix",
        "Verification failed:"
      )} ${
        error instanceof Error
          ? error.message
          : t("jevSubmenu.providerError", "provider error")
      }`;
    }

    this.options.tui.requestRender();
  }

  private async handleKeySubmit() {
    try {
      await this.verifyKey();
    } catch (error) {
      this.notice = `${t(
        "jevSubmenu.verificationFailedPrefix",
        "Verification failed:"
      )} ${
        error instanceof Error
          ? error.message
          : t("jevSubmenu.providerError", "provider error")
      }`;
      this.mode = "key";
      this.options.tui.requestRender();
    }
  }

  private save(selection: JevProviderSelection) {
    const saved = this.options.onSelection?.(selection) ?? false;

    if (saved) {
      this.options.done(selection.classifier);
    } else {
      this.mode = "list";
      this.notice = t(
        "jevSubmenu.verifiedNotSaved",
        "Verified, but settings could not be saved."
      );
    }

    return saved;
  }
}
