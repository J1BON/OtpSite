/**
 * Pre-start checks for OTP - J1BON (used by start.bat).
 * - Required: site auth + PvaDeals API
 * - Optional: Durain API + panel catalog sync
 */
import { spawn } from "child_process";
import { existsSync, readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

function loadEnvFile(name) {
  const path = resolve(root, name);
  if (!existsSync(path)) return false;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
  return true;
}

function runNode(script, args = []) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: root,
      stdio: "inherit",
      env: process.env,
    });
    child.on("close", (code) => resolve(code === 0));
  });
}

loadEnvFile(".env");
loadEnvFile(".env.local");

if (!existsSync(resolve(root, ".env")) && !existsSync(resolve(root, ".env.local"))) {
  console.error("\nERROR: Create .env or .env.local (copy from .env.example).\n");
  process.exit(1);
}

console.log("\n--- Site + PvaDeals check ---\n");
if (!(await runNode("scripts/verify-setup.mjs"))) {
  process.exit(1);
}

const hasDurian =
  Boolean(process.env.DURIAN_USERNAME?.trim()) &&
  Boolean(process.env.DURIAN_API_KEY?.trim());

if (hasDurian) {
  console.log("\n--- Durain check ---\n");
  await runNode("scripts/verify-durain-setup.mjs");
}

console.log("\n--- PvaDeals service catalog ---\n");
if (!(await runNode("scripts/sync-services.mjs"))) {
  process.exit(1);
}

if (hasDurian) {
  console.log("\n--- Durain service catalog (panel) ---\n");
  const hasPanel =
    Boolean(process.env.DURIAN_SESSION_COOKIE?.trim()) ||
    existsSync(resolve(root, ".cache", "panel-cookies.json"));

  if (!hasPanel) {
    console.warn(
      "SKIP: No panel session yet. Durain tab needs names from the panel.",
    );
    console.warn("      Run: npm run panel-login");
    console.warn("      Or use /durain/panel-refresh after the site starts.\n");
  } else {
    const synced = await runNode("scripts/durian-auto-sync.mjs");
    if (!synced) {
      console.warn(
        "WARN: Durain panel sync failed — retry from the Durain tab or: npm run durian-sync:force\n",
      );
    }
  }
}

console.log("Pre-flight OK.\n");
