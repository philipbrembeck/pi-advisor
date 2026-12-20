import { describe, expect, it } from "bun:test";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";

const here = dirname(new URL(import.meta.url).pathname);

const enabledHosts = (process.env.PI_ADVISOR_SMOKE_HOSTS ?? "")
  .split(",")
  .map((host) => host.trim())
  .filter(Boolean);

describe.skipIf(enabledHosts.length === 0)("harness smoke tests", () => {
  it(
    "installs and runs the packaged extension across harnesses",
    { timeout: 30 * 60_000 },
    () => {
      const stdout = execFileSync(
        process.execPath,
        [
          resolve(here, "run-smoke.mjs"),
          "--host",
          enabledHosts.join(","),
          "--json",
        ],
        { encoding: "utf-8", timeout: 29 * 60_000 }
      );

      const report = JSON.parse(stdout);
      const failures: string[] = [];

      for (const result of report.results) {
        if (result.status === "skipped") {
          continue;
        }

        if (result.status !== "passed") {
          failures.push(
            `${result.host}: ${result.status} ${result.detail ?? ""}`
          );
        }

        for (const scenario of result.scenarios ?? []) {
          for (const failure of scenario.failures ?? []) {
            failures.push(`${result.host}/${scenario.scenario}: ${failure}`);
          }
        }
      }

      expect(failures).toEqual([]);
    }
  );
});
