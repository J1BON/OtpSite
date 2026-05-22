/**
 * Sync PvaDeals service catalog into .cache/pvadeals-services.json
 * Usage: node scripts/sync-services.mjs [--force]
 */
import { readFileSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

function loadEnvFile(name) {
  const path = resolve(root, name);
  if (!existsSync(path)) return;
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
}

loadEnvFile(".env");
loadEnvFile(".env.local");

const apiKey = process.env.PVADEALS_API_KEY?.trim();
if (!apiKey) {
  console.error("PVADEALS_API_KEY is missing. Add it to .env or .env.local");
  process.exit(1);
}

const res = await fetch("https://prod-v3.pvadeals.com/v3/api/services/all", {
  headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
});

const raw = await res.json();
if (!res.ok || raw.success === false) {
  console.error("Sync failed:", raw.message ?? res.status);
  process.exit(1);
}

const services = (raw.data?.services ?? [])
  .map((row) => ({
    pid: row._id,
    name: row.name?.trim() || row._id,
    cost: typeof row.STRprice === "number" ? row.STRprice : undefined,
    strStock:
      typeof row.STRstock === "number"
        ? Math.max(0, Math.floor(row.STRstock))
        : undefined,
  }))
  .filter((s) => s.pid && s.name)
  .sort((a, b) => a.name.localeCompare(b.name));

const { mkdir, writeFile } = await import("fs/promises");
const cacheDir = resolve(root, ".cache");
await mkdir(cacheDir, { recursive: true });
const payload = JSON.stringify({
  updatedAt: new Date().toISOString(),
  services,
});
const cacheFile = resolve(cacheDir, "pvadeals-services.json");
await writeFile(cacheFile, payload, "utf8");
/** Legacy path used by old Desktop\\PvaDeals — same catalog, string pids only */
await writeFile(resolve(cacheDir, "services.json"), payload, "utf8");

console.log(
  `Synced ${services.length} services to .cache/pvadeals-services.json (+ services.json legacy)`,
);
