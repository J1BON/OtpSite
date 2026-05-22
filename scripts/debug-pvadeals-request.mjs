import fs from "fs";
import path from "path";

const root = path.resolve(import.meta.dirname, "..");
for (const name of [".env", ".env.local"]) {
  const file = path.join(root, name);
  if (!fs.existsSync(file)) continue;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) {
      process.env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, "");
    }
  }
}

const requestId = process.argv[2]?.trim();
const key = process.env.PVADEALS_API_KEY?.trim();
if (!requestId || !key) {
  console.error("Usage: node scripts/debug-pvadeals-request.mjs <requestId>");
  process.exit(1);
}

const res = await fetch(
  `https://prod-v3.pvadeals.com/v3/api/request/${encodeURIComponent(requestId)}`,
  {
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
  },
);
const raw = await res.json();
console.error("http", res.status, "success", raw.success, "message", raw.message ?? "");
const d = raw.data ?? {};
if (!Object.keys(d).length) {
  console.error("keys", Object.keys(raw));
}
const pick = {
  status: d.status,
  messageCounter: d.messageCounter,
  number: d.number,
  code: d.code,
  message: d.message,
  sms: d.sms,
  verificationCode: d.verificationCode,
  codes: d.codes,
  messages: d.messages,
};
console.log(JSON.stringify(pick, null, 2));
