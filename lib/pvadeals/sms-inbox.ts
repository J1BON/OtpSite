import { promises as fs } from "fs";
import path from "path";
import { extractVerificationCode } from "@/lib/pvadeals/pvadeals-api";
import { setLiveSms } from "@/lib/pvadeals/sms-live-cache";

export type SmsInboxEntry = {
  requestId: string;
  message: string;
  code: string;
  receivedAt: string;
};

const INBOX_DIR = path.join(process.cwd(), ".cache", "sms-inbox");

function inboxPath(requestId: string): string {
  const safe = requestId.replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(INBOX_DIR, `${safe}.json`);
}

export async function storeSmsInbox(
  requestId: string,
  message: string,
): Promise<SmsInboxEntry> {
  const trimmed = message.trim();
  const code = extractVerificationCode(trimmed);
  const entry: SmsInboxEntry = {
    requestId,
    message: trimmed,
    code: code || "",
    receivedAt: new Date().toISOString(),
  };
  await fs.mkdir(INBOX_DIR, { recursive: true });
  await fs.writeFile(inboxPath(requestId), JSON.stringify(entry), "utf8");
  if (code) {
    setLiveSms(requestId, code, entry.message);
  }
  return entry;
}

export async function readSmsInbox(
  requestId: string,
): Promise<SmsInboxEntry | null> {
  try {
    const raw = await fs.readFile(inboxPath(requestId), "utf8");
    return JSON.parse(raw) as SmsInboxEntry;
  } catch {
    return null;
  }
}

export async function clearSmsInbox(requestId: string): Promise<void> {
  try {
    await fs.unlink(inboxPath(requestId));
  } catch {
    // ignore
  }
}
