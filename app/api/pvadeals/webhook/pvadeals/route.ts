import { NextRequest, NextResponse } from "next/server";
import { storeSmsInbox } from "@/lib/pvadeals/sms-inbox";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type WebhookPayload = {
  event?: string;
  timestamp?: string;
  requestId?: string;
  serviceId?: string;
  number?: string;
  message?: string;
};

function webhookAuthorized(request: NextRequest): boolean {
  const secret = process.env.PVADEALS_WEBHOOK_SECRET?.trim();
  if (!secret) return true;

  const header =
    request.headers.get("x-webhook-secret") ??
    request.headers.get("x-pvadeals-secret") ??
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");

  return header === secret;
}

export async function POST(request: NextRequest) {
  let body: WebhookPayload = {};
  try {
    body = (await request.json()) as WebhookPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!webhookAuthorized(request)) {
    console.warn("[webhook/pvadeals] rejected: secret mismatch");
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const event = String(body.event ?? "").trim();
  const requestId = body.requestId?.trim();
  const message = typeof body.message === "string" ? body.message.trim() : "";

  if (event === "sms_received" && requestId && message) {
    await storeSmsInbox(requestId, message);
    console.info(`[webhook/pvadeals] sms_received requestId=${requestId}`);
    return NextResponse.json({ ok: true, stored: true });
  }

  if (event && requestId) {
    console.info(`[webhook/pvadeals] ${event} requestId=${requestId}`);
  }

  return NextResponse.json({ ok: true, ignored: true, event: event || null });
}

/** Lets you confirm the URL is reachable (PvaDeals dashboard test / browser). */
export async function GET() {
  return NextResponse.json({
    ok: true,
    app: "otp-j1bon",
    endpoint: "/api/pvadeals/webhook/pvadeals",
    expects: {
      method: "POST",
      event: "sms_received",
      fields: ["requestId", "message"],
    },
    secretRequired: Boolean(process.env.PVADEALS_WEBHOOK_SECRET?.trim()),
  });
}
