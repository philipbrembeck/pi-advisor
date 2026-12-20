import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const run = (command, args, options = {}) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: options.env,
      cwd: options.cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let finished = false;

    const finish = (error) => {
      if (finished) {
        return;
      }

      finished = true;
      clearTimeout(timer);

      if (error) {
        reject(Object.assign(error, { stdout, stderr }));
      } else {
        resolve({ stdout, stderr });
      }
    };

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(
        Object.assign(new Error("command timed out"), { code: "ETIMEDOUT" })
      );
    }, options.timeoutMs ?? 300_000);

    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => finish(error));
    child.on("close", (code, signal) => {
      if (code === 0) {
        finish(null);
      } else {
        finish(
          Object.assign(new Error(`command exited ${code ?? signal}`), { code })
        );
      }
    });
  });

export const spawnWithOutput = (command, args, options = {}) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: options.env,
      cwd: options.cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let settled = false;
    let finished = false;
    const timers = [];

    const finish = (reason) => {
      if (finished) {
        return;
      }

      finished = true;

      for (const timer of timers) {
        clearTimeout(timer);
      }

      if (reason !== "exit") {
        child.kill("SIGKILL");
      }

      resolve({ stdout, stderr, killed: reason !== "exit" });
    };

    timers.push(
      setTimeout(() => finish("timeout"), options.timeoutMs ?? 240_000)
    );
    child.stdout.on("data", (chunk) => {
      stdout += chunk;

      if (
        options.settleEvent &&
        !settled &&
        stdout.includes(`"type":"${options.settleEvent}"`)
      ) {
        settled = true;
        timers.push(setTimeout(() => finish("settled"), 5000));
      }
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => reject(error));
    child.on("close", () => finish("exit"));
  });

export const createEnv = () => {
  const root = mkdtempSync(join(tmpdir(), "pi-advisor-smoke-"));

  const layout = {
    root,
    home: join(root, "home"),
    prefix: join(root, "prefix"),
    work: join(root, "work"),
    pkg: join(root, "pkg"),
    mockLog: join(root, "mock-requests.jsonl"),
  };

  for (const dir of [layout.home, layout.prefix, layout.work, layout.pkg]) {
    mkdirSync(dir, { recursive: true });
  }

  return layout;
};

export const destroyEnv = (layout) => {
  rmSync(layout.root, { recursive: true, force: true });
};

export const writeJson = (path, value) => {
  writeFileSync(path, JSON.stringify(value, null, 2));
};

export const startMockProvider = (mockScript, logPath) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [mockScript], {
      env: { ...process.env, PI_SMOKE_MOCK_LOG: logPath },
      stdio: ["ignore", "pipe", "inherit"],
    });

    const timer = setTimeout(
      () => reject(new Error("mock provider did not start")),
      10_000
    );

    const onFirstOutput = (chunk) => {
      try {
        const { port } = JSON.parse(chunk.toString());
        clearTimeout(timer);
        resolve({ child, port });
      } catch {
        reject(new Error("mock provider sent no port"));
      }
    };

    child.stdout.once("data", onFirstOutput);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });

export const stopMockProvider = (mock) => {
  mock?.child?.kill();
};

export const modelsConfig = (port) => ({
  providers: {
    smoke: {
      baseUrl: `http://127.0.0.1:${port}/v1`,
      api: "openai-completions",
      apiKey: "smoke-key",
      models: [
        { id: "smoke-executor" },
        { id: "smoke-advisor" },
        { id: "smoke-gate-executor" },
        { id: "smoke-gate-advisor" },
      ],
    },
  },
});
