/**
 * Checks Durain env + Durian API + panel cache path used by the main site.
 */
import { readFileSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const DURIAN_SERVICES = resolve(root, ".cache", "durain-services.json");
const LEGACY_SERVICES = resolve(root, ".cache", "services.json");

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

const missing = [];
if (!process.env.DURIAN_USERNAME?.trim()) missing.push("DURIAN_USERNAME");
if (!process.env.DURIAN_API_KEY?.trim()) missing.push("DURIAN_API_KEY");
if (!process.env.SITE_AUTH_USERNAME?.trim()) missing.push("SITE_AUTH_USERNAME");
if (!process.env.SITE_AUTH_PASSWORD?.trim()) missing.push("SITE_AUTH_PASSWORD");
if (!process.env.SITE_AUTH_SECRET?.trim()) missing.push("SITE_AUTH_SECRET");

if (missing.length) {
  console.error("ERROR: Missing in .env:", missing.join(", "));
  process.exit(1);
}

const hasPanelEnv = Boolean(process.env.DURIAN_SESSION_COOKIE?.trim());
const hasPanelDisk = existsSync(resolve(root, ".cache", "panel-cookies.json"));
const hasDurainCache = existsSync(DURIAN_SERVICES);
const hasLegacyCache = existsSync(LEGACY_SERVICES);

if (hasLegacyCache && !hasDurainCache) {
  console.warn(
    "WARN: Found .cache/services.json but not durain-services.json.",
  );
  console.warn(
    "      Run: npm run durian-sync:force  (script now writes the correct file)",
  );
}

let cacheCount = 0;
if (hasDurainCache) {
  try {
    const parsed = JSON.parse(readFileSync(DURIAN_SERVICES, "utf8"));
    cacheCount = parsed.services?.length ?? 0;
    console.log(`OK  Durain catalog cache: ${cacheCount} services (durain-services.json)`);
  } catch {
    console.warn("WARN: durain-services.json exists but could not be parsed");
  }
} else {
  console.warn("WARN: No durain-services.json — sync panel catalog:");
  console.warn("      npm run panel-login && npm run durian-sync:force");
  console.warn("      or sign in → /durain/panel-refresh on the site");
}

if (!hasPanelEnv && !hasPanelDisk) {
  console.warn("WARN: No panel session (DURIAN_SESSION_COOKIE or panel-cookies.json)");
  console.warn("      Service names may be missing until panel is linked.");
}

const username = process.env.DURIAN_USERNAME.trim();
const apiKey = process.env.DURIAN_API_KEY.trim();
const base = "https://api.durianrcs.com/out/ext_api/";

function durianUrl(endpoint, params) {
  const url = new URL(endpoint, base);
  url.searchParams.set("name", username);
  url.searchParams.set("ApiKey", apiKey);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  }
  return url.toString();
}

let testPid = "1";
if (cacheCount > 0) {
  try {
    const parsed = JSON.parse(readFileSync(DURIAN_SERVICES, "utf8"));
    testPid = String(parsed.services[0]?.pid ?? 1);
  } catch {
    /* keep default */
  }
}

try {
  const balRes = await fetch(durianUrl("getUserInfo", {}));
  const bal = await balRes.json();
  if (bal.code === 200 && bal.data != null) {
    const credits =
      typeof bal.data === "number"
        ? bal.data
        : typeof bal.data?.score === "number"
          ? bal.data.score
          : typeof bal.data?.balance === "number"
            ? bal.data.balance
            : typeof bal.data?.points === "number"
              ? bal.data.points
              : null;
    if (credits === null) {
      console.error("FAIL Balance: unexpected shape", JSON.stringify(bal.data));
      process.exit(1);
    }
    console.log(`OK  Durian balance: ${credits} credits`);
  } else {
    console.error("FAIL Balance:", bal.msg ?? bal.code);
    process.exit(1);
  }

  const stockRes = await fetch(
    durianUrl("getCountryPhoneNum", { pid: testPid }),
  );
  const stock = await stockRes.json();
  if (stock.code === 200 && stock.data && typeof stock.data === "object") {
    const entries = Object.entries(stock.data).filter(
      ([, v]) => Number(v) > 0,
    );
    const usKeys = entries.filter(([k]) =>
      /^(us|usa|840|1)$/i.test(String(k).trim()),
    );
    console.log(
      `OK  Live stock for pid ${testPid}: ${entries.length} countries with stock`,
    );
    if (usKeys.length) {
      console.log(
        `    US keys: ${usKeys.map(([k, v]) => `${k}=${v}`).join(", ")}`,
      );
    }
  } else {
    console.error("FAIL getCountryPhoneNum:", stock.msg ?? stock.code);
    process.exit(1);
  }
} catch (err) {
  console.error("FAIL Network:", err instanceof Error ? err.message : err);
  process.exit(1);
}

console.log("Durain setup check passed.");
