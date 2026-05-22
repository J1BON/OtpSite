/**
 * Checks .env / .env.local and PvaDeals API before starting the site.
 */
import { readFileSync, existsSync } from "fs";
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

loadEnvFile(".env");
loadEnvFile(".env.local");
const hasEnv =
  existsSync(resolve(root, ".env")) || existsSync(resolve(root, ".env.local"));
if (!hasEnv) {
  console.error("ERROR: Create .env or .env.local (copy from .env.example).");
  process.exit(1);
}

const missing = [];
if (!process.env.PVADEALS_API_KEY?.trim()) missing.push("PVADEALS_API_KEY");
if (!process.env.SITE_AUTH_USERNAME?.trim()) missing.push("SITE_AUTH_USERNAME");
if (!process.env.SITE_AUTH_PASSWORD?.trim()) missing.push("SITE_AUTH_PASSWORD");
if (!process.env.SITE_AUTH_SECRET?.trim()) missing.push("SITE_AUTH_SECRET");

if (missing.length) {
  console.error("ERROR: Missing in .env:", missing.join(", "));
  process.exit(1);
}

const apiKey = process.env.PVADEALS_API_KEY.trim();

let balanceOk = false;
let serviceCount = 0;

try {
  const balRes = await fetch("https://prod-v3.pvadeals.com/v3/api/balance", {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
  });
  const bal = await balRes.json();
  if (balRes.ok && bal.success && typeof bal.data?.credits === "number") {
    balanceOk = true;
    console.log(`OK  Balance: $${bal.data.credits.toFixed(2)}`);
  } else {
    console.error("FAIL Balance:", bal.message ?? balRes.status);
    process.exit(1);
  }

  const svcRes = await fetch(
    "https://prod-v3.pvadeals.com/v3/api/services/all",
    {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
    },
  );
  const svc = await svcRes.json();
  if (!svcRes.ok || svc.success === false) {
    console.error("FAIL Services:", svc.message ?? svcRes.status);
    process.exit(1);
  }
  serviceCount = (svc.data?.services ?? []).length;
  console.log(`OK  PvaDeals services: ${serviceCount}`);
} catch (err) {
  console.error("FAIL Network:", err instanceof Error ? err.message : err);
  process.exit(1);
}

if (!balanceOk || serviceCount < 1) {
  process.exit(1);
}

console.log("OK  Site auth variables set");
console.log("Setup check passed.");
