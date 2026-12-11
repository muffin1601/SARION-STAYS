import { spawn, spawnSync } from "node:child_process";

// Dedicated port so another local app (e.g. one on :3000) is never tested by mistake.
// Override with E2E_BASE_URL, e.g. to reuse a running dev server: E2E_BASE_URL=http://127.0.0.1:3001
const baseUrl = (process.env.E2E_BASE_URL || "http://127.0.0.1:3210").replace(/\/$/, "");
const port = new URL(baseUrl).port || "80";
let server;
let serverExited = false;
let exitCode = 1;

/** "sarion" when this app answers, "other" when a different app holds the port, "down" when nothing does. */
async function probe() {
  try {
    const response = await fetch(`${baseUrl}/login`);
    const html = await response.text();
    return response.ok && html.includes("Sarion Stays") ? "sarion" : "other";
  } catch {
    return "down";
  }
}

async function waitForServer() {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (serverExited) throw new Error(`Next.js exited before becoming ready. If "next dev" is already running for this project, reuse it: E2E_BASE_URL=http://127.0.0.1:<its port> npm run test:e2e`);
    const state = await probe();
    if (state === "sarion") return;
    if (state === "other") throw new Error(`${baseUrl} is serving a different application. Set E2E_BASE_URL to a free port or to this app's server.`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Next.js did not become ready within 90 seconds.");
}

function stopServer() {
  if (!server?.pid || serverExited) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(server.pid), "/t", "/f"], { stdio: "ignore" });
  } else {
    server.kill("SIGTERM");
  }
}

try {
  const state = await probe();
  if (state === "other") throw new Error(`${baseUrl} is serving a different application. Set E2E_BASE_URL to a free port or to this app's server.`);
  if (state === "down") {
    server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", port], { stdio: "inherit", shell: false });
    server.once("exit", () => { serverExited = true; });
    await waitForServer();
  }
  const playwright = spawn(process.execPath, ["node_modules/@playwright/test/cli.js", "test"], {
    stdio: "inherit",
    shell: false,
    env: { ...process.env, PLAYWRIGHT_EXTERNAL_SERVER: "1", E2E_BASE_URL: baseUrl },
  });
  exitCode = await new Promise((resolve, reject) => {
    playwright.once("error", reject);
    playwright.once("exit", (code) => resolve(code ?? 1));
  });
} catch (error) {
  console.error(`\n[e2e] ${error instanceof Error ? error.message : error}\n`);
} finally {
  stopServer();
}
process.exit(exitCode);
