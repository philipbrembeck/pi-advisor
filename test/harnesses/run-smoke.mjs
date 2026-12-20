#!/usr/bin/env node
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve as resolvePath } from "node:path";

import {
  createEnv,
  destroyEnv,
  modelsConfig,
  startMockProvider,
  stopMockProvider,
  writeJson,
} from "./lib/env.mjs";
import { installGlobal } from "./lib/hosts-helpers.mjs";
import { hosts } from "./lib/hosts.mjs";

const here = import.meta.dirname;
const repoRoot = resolvePath(here, "../..");

const parseArgs = (argv) => {
  const options = {
    hosts: [],
    scenarios: ["consult", "gate"],
    keep: false,
    json: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--host") {
      options.hosts = (argv[index + 1] ?? "").split(",");
      index += 1;
    } else if (arg === "--scenario") {
      options.scenarios = (argv[index + 1] ?? "").split(",");
      index += 1;
    } else if (arg === "--keep") {
      options.keep = true;
    } else if (arg === "--json") {
      options.json = true;
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "usage: node test/harnesses/run-smoke.mjs [--host pi,feynman,my-pi,mu,all] [--scenario consult,gate] [--keep] [--json]"
      );
      process.exit(0);
    } else {
      console.error(`unknown argument: ${arg}`);
      process.exit(2);
    }
  }

  if (options.hosts.length === 0 || options.hosts.includes("all")) {
    options.hosts = Object.keys(hosts);
  }

  return options;
};

const waitFor = (command, args, options = {}) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      stdio: ["ignore", "ignore", "inherit"],
    });

    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve(null);
      } else {
        reject(new Error(`${command} exited ${code}`));
      }
    });
  });

const packPackage = async (layout) => {
  const name = await new Promise((resolve, reject) => {
    const child = spawn("npm", ["pack", "--pack-destination", layout.root], {
      cwd: repoRoot,
      stdio: ["ignore", "pipe", "inherit"],
    });

    let stdout = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve(stdout.trim().split("\n").pop());
      } else {
        reject(new Error(`npm pack exited ${code}`));
      }
    });
  });

  const extracted = join(layout.root, "extracted");
  mkdirSync(extracted, { recursive: true });
  await waitFor("tar", ["-xzf", join(layout.root, name), "-C", extracted]);
  const pkgDir = join(layout.pkg, "pi-advisor-flow");
  mkdirSync(layout.pkg, { recursive: true });
  rmSync(pkgDir, { recursive: true, force: true });
  await waitFor("mv", [join(extracted, "package"), pkgDir]);

  return pkgDir;
};

const parseSessionEvents = (stdout) => {
  const events = [];

  for (const line of stdout.split("\n")) {
    if (!line.startsWith("{")) {
      continue;
    }

    try {
      events.push(JSON.parse(line));
    } catch {
      continue;
    }
  }

  return events;
};

const collectFacts = (events) => {
  const facts = {
    systemTools: [],
    advisorToolResults: [],
    bashToolResults: [],
    finalText: "",
    loadErrors: [],
  };

  for (const event of events) {
    if (event.type === "message_start" && event.message?.role === "system") {
      facts.systemTools = (event.message.toolsAdded ?? []).map(
        (tool) => tool.name
      );
    }

    if (event.type === "message_end" && event.message?.role === "toolResult") {
      const { message } = event;

      const entry = {
        toolName: message.toolName,
        isError: Boolean(message.isError),
        text: (message.content ?? []).map((part) => part.text ?? "").join(""),
      };

      if (message.toolName === "ask_advisor") {
        facts.advisorToolResults.push(entry);
      }

      if (message.toolName === "bash") {
        facts.bashToolResults.push(entry);
      }
    }

    if (event.type === "message_end" && event.message?.role === "assistant") {
      const content = event.message.content ?? [];
      const text = content.find((part) => part.type === "text");

      if (text) {
        facts.finalText = text.text ?? "";
      }
    }

    if (event.error instanceof Error) {
      facts.loadErrors.push(event.error.message);
    }
  }

  return facts;
};

const readMockLog = (layout) => {
  try {
    return readFileSync(layout.mockLog, "utf-8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
};

const assertScenarioConsult = (facts, mockLog) => {
  const failures = [];

  const requiredTools = [
    "ask_advisor",
    "record_advisor_outcome",
    "advisor_config",
  ];

  for (const tool of requiredTools) {
    if (!facts.systemTools.includes(tool)) {
      failures.push(`missing tool in system prompt: ${tool}`);
    }
  }

  if (!mockLog.some((request) => request.model === "smoke-advisor")) {
    failures.push(
      "advisor model was never consulted through the host model registry"
    );
  }

  if (!mockLog.some((request) => request.tools?.includes("ask_advisor"))) {
    failures.push("executor never received the ask_advisor tool");
  }

  const [result] = facts.advisorToolResults;

  if (result) {
    if (result.isError) {
      failures.push(
        `ask_advisor returned an error: ${result.text.slice(0, 200)}`
      );
    }

    if (!result.text.includes('"decision":"proceed"')) {
      failures.push("advisor decision payload missing from tool result");
    }
  } else {
    failures.push("no ask_advisor tool result recorded");
  }

  if (!facts.finalText) {
    failures.push("executor produced no final text");
  }

  return failures;
};

const assertScenarioGate = (facts, mockLog) => {
  const failures = [];

  if (!mockLog.some((request) => request.model === "smoke-gate-advisor")) {
    failures.push("gate advisor model was never consulted");
  }

  const executed = facts.bashToolResults.filter((result) => !result.isError);

  const blocked = facts.bashToolResults.filter(
    (result) => result.isError && result.text.includes("current tool blocked")
  );

  if (executed.length === 0) {
    failures.push("first repeated tool action never executed");
  }

  if (blocked.length === 0) {
    failures.push("no tool action was blocked by the enforced loop gate");
  }

  return failures;
};

const scenarioConfigs = {
  consult: {
    model: "smoke/smoke-executor",
    prompt: "Run the smoke check",
    advisorConfig: { advisor: "smoke/smoke-advisor" },
  },
  gate: {
    model: "smoke/smoke-gate-executor",
    prompt: "Run the gate check",
    advisorConfig: {
      advisor: "smoke/smoke-gate-advisor",
      advisorLoopThreshold: 2,
    },
  },
};

const runScenario = async (host, layout, scenario) => {
  const config = scenarioConfigs[scenario];
  writeJson(join(host.agentDir(layout), "advisor.json"), config.advisorConfig);
  rmSync(layout.mockLog, { force: true });
  console.error(`  step: scenario ${scenario} (${config.model})...`);

  const run = await host.runOneShot(layout, {
    model: config.model,
    prompt: config.prompt,
    timeoutMs: 240_000,
  });

  const facts = collectFacts(parseSessionEvents(run.stdout));
  const mockLog = readMockLog(layout);

  const failures =
    scenario === "consult"
      ? assertScenarioConsult(facts, mockLog)
      : assertScenarioGate(facts, mockLog);

  return { scenario, failures, facts, mockLog };
};

const runHost = async (hostId, layout, pkgDir, options) => {
  const host = hosts[hostId];

  const result = {
    host: hostId,
    label: host.label,
    status: "passed",
    scenarios: [],
    detail: "",
  };

  if (host.unsupportedReason) {
    result.status = "skipped";
    result.detail = host.unsupportedReason;

    return result;
  }

  console.error("  step: installing harness...");

  try {
    await installGlobal(layout, host.npmSpec);
  } catch (error) {
    result.status = "install-failed";
    result.detail = `harness install failed: ${String(error.message).slice(0, 300)}`;

    return result;
  }

  console.error("  step: installing pi-advisor-flow package...");

  try {
    await host.installPackage(layout, pkgDir);
  } catch (error) {
    result.status = "install-failed";
    result.detail = `pi-advisor-flow install failed: ${String(error.message).slice(0, 300)}`;

    return result;
  }

  console.error("  step: running scenarios...");

  for (const scenario of options.scenarios) {
    let outcome;

    try {
      outcome = await runScenario(host, layout, scenario);
    } catch (error) {
      result.scenarios.push({
        scenario,
        failures: [`run crashed: ${String(error.message).slice(0, 300)}`],
      });
      result.status = "runtime-failed";

      continue;
    }

    result.scenarios.push(outcome);

    if (outcome.failures.length > 0 && result.status === "passed") {
      const loadFailure = outcome.failures.some((failure) =>
        failure.includes("missing tool in system prompt")
      );

      result.status = loadFailure ? "load-failed" : "runtime-failed";
    }
  }

  return result;
};

const summarize = (result) => {
  if (result.status === "passed") {
    return "PASS";
  }

  return result.status === "skipped" ? "SKIP" : "FAIL";
};

const main = async () => {
  const options = parseArgs(process.argv.slice(2));
  const layout = createEnv();
  let mock;
  const results = [];

  try {
    console.error("packing pi-advisor-flow (release build)...");
    const pkgDir = await packPackage(layout);
    console.error(`packed artifact extracted to ${pkgDir}`);
    mock = await startMockProvider(
      join(here, "mock-provider.mjs"),
      layout.mockLog
    );
    const modelsContent = JSON.stringify(modelsConfig(mock.port), null, 2);

    for (const hostId of options.hosts) {
      const host = hosts[hostId];

      if (!host) {
        results.push({
          host: hostId,
          status: "skipped",
          detail: "unknown host",
        });

        continue;
      }

      const agentDir = host.agentDir?.(layout);

      if (agentDir && !host.unsupportedReason) {
        mkdirSync(agentDir, { recursive: true });
        writeFileSync(join(agentDir, "models.json"), modelsContent);
      }

      console.error(`running host: ${hostId} (${host.label})`);
      const result = await runHost(hostId, layout, pkgDir, options);

      if (agentDir && !host.unsupportedReason) {
        result.agentDir = agentDir;
        result.configPath = join(agentDir, "advisor.json");
      }

      results.push(result);
      console.error(
        `  -> ${summarize(result)} [${result.status}]${result.detail ? ` ${result.detail}` : ""}`
      );

      for (const scenario of result.scenarios) {
        if (scenario.failures.length === 0) {
          console.error(`     scenario ${scenario.scenario}: PASS`);
        } else {
          for (const failure of scenario.failures) {
            console.error(
              `     scenario ${scenario.scenario}: FAIL ${failure}`
            );
          }
        }
      }
    }
  } finally {
    stopMockProvider(mock);

    if (options.keep) {
      console.error(`kept environment: ${layout.root}`);
    } else {
      destroyEnv(layout);
    }
  }

  if (options.json) {
    console.log(JSON.stringify({ results }, null, 2));
  }

  const failed = results.some((result) => result.status.endsWith("failed"));
  process.exitCode = failed ? 1 : 0;
};

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
