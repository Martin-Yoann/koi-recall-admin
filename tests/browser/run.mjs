import { spawn } from "node:child_process";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

async function main() {
  const server = spawn(
    process.execPath,
    [
      path.resolve("node_modules/next/dist/bin/next"),
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      "3024",
    ],
    { stdio: "inherit", windowsHide: true },
  );
  let startupError;
  server.on("error", (error) => {
    startupError = error;
  });
  try {
    let ready = false;
    for (let attempt = 0; attempt < 120; attempt++) {
      if (startupError) throw startupError;
      if (server.exitCode !== null)
        throw new Error("Browser test server exited before readiness.");
      try {
        ready = (
          await fetch("http://127.0.0.1:3024/login", {
            signal: AbortSignal.timeout(1000),
          })
        ).ok;
      } catch {
        /* server is still starting */
      }
      if (ready) break;
      await delay(250);
    }
    if (!ready) throw new Error("Browser test server did not become ready.");
    for (const script of [
      path.join(import.meta.dirname, "access-policy.mjs"),
      path.resolve("scripts/replacement-regression.cjs"),
    ]) {
      await new Promise((resolve, reject) => {
        const test = spawn(process.execPath, [script], {
          stdio: "inherit",
          windowsHide: true,
          env: {
            ...process.env,
            ADMIN_BROWSER_BASE_URL: "http://127.0.0.1:3024",
            VERIFICATION_BASE: "http://127.0.0.1:3024",
          },
        });
        test.on("error", reject);
        test.on("exit", (code) =>
          code === 0
            ? resolve()
            : reject(new Error(`Browser regressions failed (${code}).`)),
        );
      });
    }
  } finally {
    server.kill();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
