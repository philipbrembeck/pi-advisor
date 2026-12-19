import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "..");

const lint = (input: string) =>
  spawnSync(
    process.execPath,
    ["lint", "--no-script", "--stdin", "--stdin-filename", "src/lint-probe.ts"],
    { cwd: projectRoot, encoding: "utf-8", input }
  );

describe("Bun lint configuration", () => {
  test("runs the local undeclared dependency rule", () => {
    const result = lint(
      'import x from "definitely-missing-pi-advisor-package";\n\nconsole.log(x);\n'
    );

    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toContain(
      "local-rules(no-undeclared-dependencies)"
    );
  });

  test("runs Ultracite anti-slop rules", () => {
    const result = lint(
      "export const f = (xs: number[]) => xs.filter((x) => x > 0).map((x) => x * 2);\n"
    );

    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toContain(
      "anti-slop(no-array-filter-map)"
    );
  });
});
