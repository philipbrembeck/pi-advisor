import { join } from "node:path";

import { run } from "./env.mjs";

const SENSITIVE_KEY = /(?:_KEY|_TOKEN|_SECRET|API_)/u;

export const installGlobal = (
  layout,
  spec,
  { timeoutMs = 600_000, extraArgs = [] } = {}
) =>
  run(
    "npm",
    [
      "install",
      "--prefix",
      layout.prefix,
      "--save-exact",
      "--no-audit",
      "--no-fund",
      ...spec.split(" "),
      ...extraArgs,
    ],
    {
      cwd: layout.root,
      timeoutMs,
    }
  );

export const hostBin = (layout, binName) =>
  join(layout.prefix, "node_modules", ".bin", binName);

export const hostEnv = (layout, extra = {}) => {
  const env = {};

  for (const [key, value] of Object.entries(process.env)) {
    if (SENSITIVE_KEY.test(key)) {
      continue;
    }

    env[key] = value;
  }

  delete env.PI_CODING_AGENT_DIR;
  delete env.PI_PACKAGE_DIR;
  env.HOME = layout.home;
  env.PATH = `${join(layout.prefix, "node_modules", ".bin")}:${env.PATH ?? ""}`;

  return { ...env, ...extra };
};
