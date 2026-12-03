import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

import { t } from "../i18n.ts";
import { adaptKeybindings } from "../ui/keybindings-bridge.ts";
import { SearchableModelSelector } from "../ui/model-selector.ts";
import { rowsFromComponent } from "../ui/rows.ts";
import {
  EXECUTOR_FOLLOWS_SESSION_MODEL,
  FALLBACK_ADVISOR_MODEL_DISABLED,
} from "../ui/types.ts";
import {
  effortChoices,
  getAvailableModelRefs,
  selectedEffort,
} from "./model-options.ts";

export interface AdvisorModelSelection {
  advisor: string;
  advisorEffort: string | undefined;
  advisorFallbackModel: string | undefined;
  executor: string;
  executorEffort: string | undefined;
}

export interface AdvisorModelPickerOptions {
  canContinue?: () => boolean;
  advisor: string | undefined;
  advisorEffort: string | undefined;
  advisorFallbackModel: string | undefined;
  executor: string | undefined;
  executorEffort: string | undefined;
  selectAdvisor: boolean;
  selectExecutor: boolean;
}

const isCurrentChoice = (
  choice: string | undefined,
  canContinue: () => boolean
): choice is string => Boolean(choice) && canContinue();

export const selectAdvisorModels = async (
  ctx: ExtensionContext,
  options: AdvisorModelPickerOptions
): Promise<AdvisorModelSelection | undefined> => {
  const canContinue = () => options.canContinue?.() ?? true;

  if (!canContinue() || !ctx.hasUI) {
    return undefined;
  }

  const refs = getAvailableModelRefs(ctx);

  if (refs && refs.length === 0) {
    ctx.ui.notify(
      t(
        "notify.noSelectableModels.message",
        "No selectable models are available. Configure a provider with /login or models.json, then retry."
      ),
      "error"
    );

    return undefined;
  }

  const allOptions = [
    ...new Set(
      refs ??
        [options.executor, options.advisor].filter((ref): ref is string =>
          Boolean(ref)
        )
    ),
  ];

  let {
    advisor,
    advisorEffort,
    advisorFallbackModel,
    executor,
    executorEffort,
  } = options;

  if (options.selectExecutor) {
    const selectedExecutor = await ctx.ui.custom<string | undefined>(
      (tui, theme, hostKeybindings, done) => {
        const keybindings = adaptKeybindings(hostKeybindings);

        return rowsFromComponent(
          new SearchableModelSelector({
            allOptions: [EXECUTOR_FOLLOWS_SESSION_MODEL, ...allOptions],
            currentOption: executor || EXECUTOR_FOLLOWS_SESSION_MODEL,
            keybindings,
            onCancel: () => done(undefined),
            onSelect: done,
            theme,
            title: t("modelPicker.selectExecutor", "Select Executor Model"),
            tui,
          }),
          { focused: true, keybindings }
        );
      }
    );

    if (!isCurrentChoice(selectedExecutor, canContinue)) {
      return undefined;
    }

    const selectedExecutorEffort = await ctx.ui.select(
      t(
        "modelPicker.executorEffort",
        "Select Executor Reasoning/Thinking Level"
      ),
      effortChoices(executorEffort)
    );

    if (!isCurrentChoice(selectedExecutorEffort, canContinue)) {
      return undefined;
    }

    executor =
      selectedExecutor === EXECUTOR_FOLLOWS_SESSION_MODEL
        ? ""
        : selectedExecutor;
    executorEffort = selectedEffort(selectedExecutorEffort);
  }

  if (options.selectAdvisor) {
    const selectedAdvisor = await ctx.ui.custom<string | undefined>(
      (tui, theme, hostKeybindings, done) => {
        const keybindings = adaptKeybindings(hostKeybindings);

        return rowsFromComponent(
          new SearchableModelSelector({
            allOptions,
            currentOption: advisor || undefined,
            keybindings,
            onCancel: () => done(undefined),
            onSelect: done,
            theme,
            title: t("modelPicker.selectAdvisor", "Select Advisor Model"),
            tui,
          }),
          { focused: true, keybindings }
        );
      }
    );

    if (!isCurrentChoice(selectedAdvisor, canContinue)) {
      return undefined;
    }

    const selectedAdvisorEffort = await ctx.ui.select(
      t("modelPicker.advisorEffort", "Select Advisor Reasoning/Thinking Level"),
      effortChoices(advisorEffort)
    );

    if (!isCurrentChoice(selectedAdvisorEffort, canContinue)) {
      return undefined;
    }

    advisor = selectedAdvisor;
    advisorEffort = selectedEffort(selectedAdvisorEffort);
  }

  const selectedFallback = await ctx.ui.custom<string | undefined>(
    (tui, theme, hostKeybindings, done) => {
      const keybindings = adaptKeybindings(hostKeybindings);

      return rowsFromComponent(
        new SearchableModelSelector({
          allOptions: [
            FALLBACK_ADVISOR_MODEL_DISABLED,
            ...new Set([
              ...allOptions,
              ...(refs || !advisorFallbackModel ? [] : [advisorFallbackModel]),
            ]),
          ],
          currentOption:
            advisorFallbackModel ?? FALLBACK_ADVISOR_MODEL_DISABLED,
          keybindings,
          onCancel: () => done(undefined),
          onSelect: done,
          theme,
          title: t(
            "modelPicker.selectFallbackAdvisor",
            "Select Fallback Advisor Model (optional)"
          ),
          tui,
        }),
        { focused: true, keybindings }
      );
    }
  );

  if (selectedFallback === undefined || !canContinue()) {
    return undefined;
  }

  advisorFallbackModel =
    selectedFallback === FALLBACK_ADVISOR_MODEL_DISABLED
      ? undefined
      : selectedFallback;

  if (!advisor) {
    return undefined;
  }

  return {
    advisor,
    advisorEffort,
    advisorFallbackModel,
    executor: executor ?? "",
    executorEffort,
  };
};
