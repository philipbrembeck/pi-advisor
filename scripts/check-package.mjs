import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const packageJson = JSON.parse(readFileSync("package.json", "utf-8"));
const bundledEntry = readFileSync("dist/index.js", "utf-8");

if (
  /(?:from\s*|import\s*\(|require\s*\()\s*["']@earendil-works\/pi-tui(?:\/[^"']*)?["']/u.test(
    bundledEntry
  )
) {
  throw new Error(
    "The published entrypoint must bundle the legacy pi-tui implementation."
  );
}

const [result] = JSON.parse(
  execFileSync("npm", ["pack", "--dry-run", "--json"], {
    encoding: "utf-8",
    stdio: ["ignore", "pipe", "inherit"],
  })
);

const actualFiles = result.files.map(({ path }) => path).toSorted();

const expectedFiles = [
  "CHANGELOG.md",
  "LICENSE",
  "README.md",
  "dist/index.js",
  "docs/README.md",
  "docs/benchmark.md",
  "docs/compatibility-matrix.md",
  "docs/configuration.md",
  "docs/development.md",
  "docs/herdr.md",
  "docs/known-upstream-blockers.md",
  "docs/privacy.md",
  "docs/provider-compatibility.md",
  "extensions/index.ts",
  "locales/de.json",
  "locales/en.json",
  "locales/es.json",
  "locales/fr.json",
  "locales/pt-BR.json",
  "locales/pt.json",
  "locales/ru.json",
  "locales/uk.json",
  "locales/zh.json",
  "package.json",
  "scripts/check-bun-version.mjs",
  "skills/pi-advisor-flow/SKILL.md",
  "src/attachments.ts",
  "src/child-session.ts",
  "src/commands.ts",
  "src/commands/activation-preparation.ts",
  "src/commands/activation-settings.ts",
  "src/commands/activation.ts",
  "src/commands/advisor-tools.ts",
  "src/commands/configuration-tool-models.ts",
  "src/commands/configuration-tool-policy.ts",
  "src/commands/configuration-tool-preview.ts",
  "src/commands/configuration-tool-runtime.ts",
  "src/commands/configuration-tool-transaction.ts",
  "src/commands/configuration-tool-update.ts",
  "src/commands/configuration-tool.ts",
  "src/commands/lifecycle.ts",
  "src/commands/manual-command.ts",
  "src/commands/manual-consultation.ts",
  "src/commands/manual-progress.ts",
  "src/commands/model-commands.ts",
  "src/commands/model-options.ts",
  "src/commands/model-picker.ts",
  "src/commands/outcome-stats.ts",
  "src/commands/registration.ts",
  "src/commands/renderers.ts",
  "src/commands/runtime.ts",
  "src/commands/settings-commands.ts",
  "src/commands/settings-persistence.ts",
  "src/commands/types.ts",
  "src/config.ts",
  "src/config/args.ts",
  "src/config/defaults.ts",
  "src/config/schema-validators.ts",
  "src/config/schema.ts",
  "src/config/session-overrides.ts",
  "src/config/state.ts",
  "src/config/storage.ts",
  "src/config/types.ts",
  "src/config/validation.ts",
  "src/content-utils.ts",
  "src/conversation.ts",
  "src/follow-up.ts",
  "src/fresh-conversation-budget.ts",
  "src/fresh-conversation-data.ts",
  "src/fresh-conversation-index.ts",
  "src/fresh-conversation-result.ts",
  "src/fresh-conversation.ts",
  "src/git.ts",
  "src/herdr-block.ts",
  "src/herdr-shared.ts",
  "src/herdr.ts",
  "src/i18n.ts",
  "src/image-attachments.ts",
  "src/image-validation.ts",
  "src/images.ts",
  "src/jev/base-url.ts",
  "src/jev/classifier-key-store.ts",
  "src/jev/classifier.ts",
  "src/jev/client.ts",
  "src/jev/decisions-client.ts",
  "src/jev/decisions-response.ts",
  "src/jev/endpoint-key-store.ts",
  "src/jev/failure.ts",
  "src/jev/key-file.ts",
  "src/jev/key-store.ts",
  "src/jev/ledger.ts",
  "src/jev/openai-key-store.ts",
  "src/jev/questions.ts",
  "src/jev/state.ts",
  "src/jev/transport.ts",
  "src/model-auth.ts",
  "src/model-stream.ts",
  "src/outcome-stats.ts",
  "src/outcomes.ts",
  "src/pi-settings.ts",
  "src/preferences.ts",
  "src/redaction.ts",
  "src/scout-context.ts",
  "src/scout-curation.ts",
  "src/scout-group-serialization.ts",
  "src/scout-groups.ts",
  "src/scout-protocol.ts",
  "src/scout-reconstruct.ts",
  "src/scout-selection.ts",
  "src/scout-types.ts",
  "src/scout.ts",
  "src/session-context.ts",
  "src/session-state.ts",
  "src/tool-input-normalization.ts",
  "src/tool-result-cap.ts",
  "src/tools.ts",
  "src/tools/advisor-output.ts",
  "src/tools/budget-feedback.ts",
  "src/tools/consult-context.ts",
  "src/tools/consultation.ts",
  "src/tools/gate-policy.ts",
  "src/tools/gate-protocol.ts",
  "src/tools/jev-filter.ts",
  "src/tools/jev-turn-gate.ts",
  "src/tools/loop-gate.ts",
  "src/tools/model-access.ts",
  "src/tools/outage-notifier.ts",
  "src/tools/prompts.ts",
  "src/tools/register-ask-advisor.ts",
  "src/tools/register-lifecycle.ts",
  "src/tools/register-outcome.ts",
  "src/tools/register-renderers.ts",
  "src/tools/registration.ts",
  "src/tools/render-advisor-result.ts",
  "src/tools/render-common.ts",
  "src/tools/scout-status.ts",
  "src/tools/session-availability.ts",
  "src/tools/session.ts",
  "src/tools/types.ts",
  "src/ui-guard.ts",
  "src/ui.ts",
  "src/ui/host-theme.ts",
  "src/ui/jev-classifier-submenu.ts",
  "src/ui/jev-filter-submenu.ts",
  "src/ui/jev-provider-submenu-view.ts",
  "src/ui/jev-provider-submenu.ts",
  "src/ui/jev-setup-support.ts",
  "src/ui/keybindings-bridge.ts",
  "src/ui/manual-dialog-render.ts",
  "src/ui/manual-dialog.ts",
  "src/ui/masked-input.ts",
  "src/ui/model-multi-selector.ts",
  "src/ui/model-selector-adapter.ts",
  "src/ui/model-selector.ts",
  "src/ui/rows.ts",
  "src/ui/searchable-model-list.ts",
  "src/ui/settings-formatting.ts",
  "src/ui/settings-items-jev.ts",
  "src/ui/settings-items.ts",
  "src/ui/settings-list-adapter.ts",
  "src/ui/settings-mutations.ts",
  "src/ui/settings-selector.ts",
  "src/ui/text-setting-submenu.ts",
  "src/ui/types.ts",
  "src/usage.ts",
];

const benchmarkFiles = actualFiles.filter(
  (path) => path === "bench" || path.startsWith("bench/")
);

if (actualFiles.includes("bun.lock")) {
  throw new Error("Repository-only bun.lock leaked into the package.");
}

if (benchmarkFiles.length > 0) {
  throw new Error(
    `Repository-only benchmark files leaked into the package:\n${benchmarkFiles.join("\n")}`
  );
}

if (
  result.name !== packageJson.name ||
  result.version !== packageJson.version
) {
  throw new Error(
    `Packed metadata mismatch: ${result.name}@${result.version} (expected ${packageJson.name}@${packageJson.version})`
  );
}

if (!packageJson.pi?.skills?.includes("./skills")) {
  throw new Error('Pi package must declare the bundled "./skills" directory.');
}

if (JSON.stringify(actualFiles) !== JSON.stringify(expectedFiles)) {
  throw new Error(`Unexpected package contents:\n${actualFiles.join("\n")}`);
}

console.log(
  `Package contents verified: ${result.name}@${result.version} (${actualFiles.length} files)`
);
