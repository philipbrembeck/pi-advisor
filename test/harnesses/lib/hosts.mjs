import { join } from "node:path";

import { run, spawnWithOutput } from "./env.mjs";
import { hostBin, hostEnv } from "./hosts-helpers.mjs";

export const hosts = {
  pi: {
    label: "Pi 1.10.0",
    npmSpec: "@earendil-works/pi-coding-agent@1.10.0",
    binName: "pi",
    agentDir: (layout) => join(layout.home, ".pi", "agent"),
    env: (layout) =>
      hostEnv(layout, {
        PI_CODING_AGENT_DIR: join(layout.home, ".pi", "agent"),
      }),
    installPackage: (layout, pkgDir) =>
      run(hostBin(layout, "pi"), ["install", pkgDir], {
        env: hosts.pi.env(layout),
        timeoutMs: 300_000,
      }),
    runOneShot: (layout, { model, prompt, timeoutMs }) =>
      run(hostBin(layout, "pi"), ["--model", model, "--mode", "json", prompt], {
        env: hosts.pi.env(layout),
        cwd: layout.work,
        timeoutMs,
      }),
  },
  feynman: {
    label: "Feynman 0.5.85",
    npmSpec: "@companion-ai/feynman@0.5.85 --legacy-peer-deps=false",
    binName: "feynman",
    agentDir: (layout) => join(layout.home, ".feynman", "agent"),
    env: (layout) =>
      hostEnv(layout, {
        PI_CODING_AGENT_DIR: join(layout.home, ".feynman", "agent"),
      }),
    installPackage: (layout, pkgDir) =>
      run(hostBin(layout, "pi"), ["install", pkgDir], {
        env: hosts.feynman.env(layout),
        timeoutMs: 300_000,
      }),
    runOneShot: (layout, { model, prompt, timeoutMs }) =>
      spawnWithOutput(
        hostBin(layout, "feynman"),
        ["--mode", "json", "--model", model, "--", prompt],
        {
          env: hosts.feynman.env(layout),
          cwd: layout.work,
          timeoutMs,
          settleEvent: "agent_settled",
        }
      ),
  },
  "my-pi": {
    label: "my-pi 0.10.2",
    npmSpec: "my-pi@0.10.2",
    binName: "my-pi",
    agentDir: (layout) => join(layout.home, ".pi", "agent"),
    env: (layout) =>
      hostEnv(layout, {
        PI_CODING_AGENT_DIR: join(layout.home, ".pi", "agent"),
      }),
    installPackage: (layout, pkgDir) =>
      run(hostBin(layout, "my-pi"), ["install", pkgDir], {
        env: hosts["my-pi"].env(layout),
        timeoutMs: 300_000,
      }),
    runOneShot: (layout, { model, prompt, timeoutMs }) =>
      spawnWithOutput(
        hostBin(layout, "my-pi"),
        ["--model", model, "--mode", "json", prompt],
        {
          env: hosts["my-pi"].env(layout),
          cwd: layout.work,
          timeoutMs,
          settleEvent: "agent_settled",
        }
      ),
  },
  mu: {
    label: "mu 0.3.16 (mu-agent)",
    npmSpec: "mu-agent@0.3.16",
    binName: "mu",
    agentDir: (layout) => join(layout.home, ".mu", "agent"),
    env: (layout) =>
      hostEnv(layout, {
        MU_NO_SETUP: "1",
        MU_JUDGE: "off",
        MU_PERMISSIONS: "full",
        MU_AGENT_DIR: join(layout.home, ".mu", "agent"),
      }),
    installPackage: (layout, pkgDir) =>
      run(hostBin(layout, "mu"), ["install", pkgDir], {
        env: hosts.mu.env(layout),
        cwd: layout.work,
        timeoutMs: 300_000,
      }),
    runOneShot: (layout, { model, prompt, timeoutMs }) =>
      spawnWithOutput(
        hostBin(layout, "mu"),
        ["--model", model, "--mode", "json", prompt],
        {
          env: hosts.mu.env(layout),
          cwd: layout.work,
          timeoutMs,
          settleEvent: "agent_settled",
        }
      ),
  },
  dsh: {
    label: "DeepSeek Harness (pi2dsh)",
    unsupportedReason:
      "pi2dsh@0.28.0-next.1 requires DSH 0.2.2-alpha.3, superseded by current DSH releases; deterministic headless Cordis execution is not documented. See docs/known-upstream-blockers.md.",
  },
};
