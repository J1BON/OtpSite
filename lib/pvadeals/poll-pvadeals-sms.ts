import {
  PvaDealsApiError,
  extractVerificationCode,
  hasDeliveredSms,
  isSmsCompleted,
  smsCodeFromRequest,
  type PvaDealsPurchaseRequest,
} from "@/lib/pvadeals/pvadeals-api";
import {
  clearLiveSms,
  getLiveSms,
  setLiveSms,
} from "@/lib/pvadeals/sms-live-cache";
import { readSmsInbox } from "@/lib/pvadeals/sms-inbox";

const POLL_FETCH_TIMEOUT_MS = 20_000;

export type SmsPollResult = {
  code: string | null;
  status: string;
  allowReuse: boolean;
  allowFlag: boolean;
  messageCounter: number;
  source: "live" | "inbox" | "api" | "none";
  pending: boolean;
  /** Raw SMS text when the API has a message but pin parsing failed */
  rawMessage?: string;
};

async function fetchRequestFromApi(
  requestId: string,
  apiKey: string,
): Promise<PvaDealsPurchaseRequest> {
  const url = new URL(
    `/v3/api/request/${encodeURIComponent(requestId)}`,
    "https://prod-v3.pvadeals.com",
  );
  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    POLL_FETCH_TIMEOUT_MS,
  );

  try {
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      cache: "no-store",
      signal: controller.signal,
    });

    const trimmed = (await res.text()).trim();
    if (!trimmed) {
      throw new PvaDealsApiError(502, "Empty response from PvaDeals", 502);
    }

    if (trimmed[0] === "<" || trimmed.startsWith("<!")) {
      throw new PvaDealsApiError(
        502,
        "PvaDeals returned HTML instead of JSON — try again",
        502,
      );
    }

    let raw: {
      success?: boolean;
      data?: PvaDealsPurchaseRequest;
      message?: string;
      status?: number;
    };
    try {
      raw = JSON.parse(trimmed) as typeof raw;
    } catch {
      throw new PvaDealsApiError(
        502,
        "Invalid JSON from PvaDeals — try again",
        502,
      );
    }

    if (!res.ok || raw.success === false) {
      const status = raw.status ?? res.status;
      throw new PvaDealsApiError(
        status,
        raw.message ?? "PvaDeals request failed",
        status === 429 ? 429 : status >= 400 && status < 500 ? 400 : 502,
      );
    }

    const data = raw.data ?? ({} as PvaDealsPurchaseRequest);
    if (!data._id) {
      data._id = requestId;
    }
    return data;
  } catch (err) {
    if (err instanceof PvaDealsApiError) throw err;
    if (err instanceof Error && err.name === "AbortError") {
      throw new PvaDealsApiError(
        504,
        "PvaDeals is slow to respond — still waiting for SMS",
        202,
      );
    }
    throw new PvaDealsApiError(
      502,
      err instanceof Error ? err.message : "PvaDeals request failed",
      502,
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function pollPvaDealsSms(
  requestId: string,
): Promise<SmsPollResult> {
  const inbox = await readSmsInbox(requestId);
  if (inbox?.code) {
    setLiveSms(requestId, inbox.code, inbox.message);
    return {
      code: inbox.code,
      status: "COMPLETED",
      allowReuse: true,
      allowFlag: false,
      messageCounter: 1,
      source: "inbox",
      pending: false,
    };
  }

  const apiKey = process.env.PVADEALS_API_KEY?.trim();
  if (!apiKey) {
    throw new PvaDealsApiError(
      401,
      "PVADEALS_API_KEY is not configured",
      401,
    );
  }

  const req = await fetchRequestFromApi(requestId, apiKey);
  const status = String(req.status ?? "");
  const messageCounter =
    typeof req.messageCounter === "number" ? req.messageCounter : 0;
  const allowReuse = req.allowReuse === true;
  const allowFlag = req.allowFlag === true;
  const smsDelivered = hasDeliveredSms(req);

  if (!smsDelivered) {
    clearLiveSms(requestId);
  }

  const live = getLiveSms(requestId);
  if (live?.code && smsDelivered) {
    return {
      code: live.code,
      status,
      allowReuse,
      allowFlag,
      messageCounter,
      source: "live",
      pending: false,
      rawMessage: live.message,
    };
  }

  const texts: string[] = [];
  if (typeof req.message === "string" && req.message.trim()) {
    texts.push(req.message.trim());
  }
  if (Array.isArray(req.codes)) {
    for (const entry of req.codes) {
      if (typeof entry.message === "string" && entry.message.trim()) {
        texts.push(entry.message.trim());
      }
    }
  }

  let code = smsCodeFromRequest(req);
  const rawMessage = texts[0];

  if (!code && rawMessage && hasDeliveredSms(req)) {
    code = extractVerificationCode(rawMessage);
  }

  if (code && hasDeliveredSms(req)) {
    setLiveSms(requestId, code, rawMessage);
    return {
      code,
      status,
      allowReuse,
      allowFlag,
      messageCounter,
      source: "api",
      pending: false,
      rawMessage,
    };
  }

  const completed = isSmsCompleted(status);

  return {
    code: null,
    status,
    allowReuse,
    allowFlag,
    messageCounter,
    source: "none",
    pending: !completed,
    rawMessage: rawMessage || undefined,
  };
}

export const SMS_SERVER_POLL_MS = 350;
