export const PVADEALS_API_BASE = "https://prod-v3.pvadeals.com";

export type PvaDealsResponse<T = unknown> = {
  success: boolean;
  data: T;
  message?: string;
  status?: number;
};

export type PvaDealsService = {
  _id: string;
  name: string;
  picture?: string;
  country?: string;
  STRprice?: number;
  LTR3price?: number;
  LTR7price?: number;
  LTR14price?: number;
  LTR30price?: number;
  STRstock?: number;
  LTRstock?: number;
};

export type PvaDealsSmsCode = {
  pin?: string;
  message?: string;
  toNumber?: string;
  direction?: string;
};

export type PvaDealsPurchaseRequest = {
  _id: string;
  serviceName?: string;
  serviceId?: string;
  number: string;
  status: string;
  country?: string;
  amount?: number;
  numberType?: string;
  allowFlag?: boolean;
  allowReuse?: boolean;
  endTime?: string;
  messageCounter?: number;
  message?: string;
  sms?: string;
  code?: string;
  verificationCode?: string;
  /** SMS entries — present on GET /request/{id} when status is COMPLETED. */
  codes?: PvaDealsSmsCode[];
  messages?: Array<{ message?: string; text?: string; body?: string }>;
  [key: string]: unknown;
};

export class PvaDealsApiError extends Error {
  constructor(
    public readonly apiStatus: number,
    message: string,
    public readonly httpStatus: number,
  ) {
    super(message);
    this.name = "PvaDealsApiError";
  }
}

export function getApiKey(): string {
  const apiKey = process.env.PVADEALS_API_KEY?.trim();
  if (!apiKey) {
    throw new PvaDealsApiError(
      401,
      "PVADEALS_API_KEY is not configured on the server",
      401,
    );
  }
  return apiKey;
}

export function mapHttpStatus(status: number): number {
  if (status === 200) return 200;
  if (status === 401) return 401;
  if (status === 404) return 404;
  if (status === 422) return 400;
  if (status === 429) return 429;
  if (status >= 400 && status < 500) return 400;
  if (status >= 500) return 502;
  return 502;
}

const FETCH_TIMEOUT_MS = 25_000;

export async function fetchPvaDeals<T>(
  path: string,
  options?: {
    method?: "GET" | "POST";
    body?: unknown;
  },
): Promise<T> {
  const apiKey = getApiKey();
  const url = new URL(path, PVADEALS_API_BASE);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(url, {
      method: options?.method ?? "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
        ...(options?.body != null
          ? { "Content-Type": "application/json" }
          : {}),
      },
      body:
        options?.body != null ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new PvaDealsApiError(
        504,
        "PvaDeals API request timed out. Try again.",
        504,
      );
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }

  const text = await res.text();
  const trimmed = text.trim();

  if (!trimmed) {
    throw new PvaDealsApiError(
      res.status || 502,
      `PvaDeals API returned an empty response (${res.status})`,
      mapHttpStatus(res.status || 502),
    );
  }

  let raw: PvaDealsResponse<T>;
  try {
    raw = JSON.parse(trimmed) as PvaDealsResponse<T>;
  } catch {
    throw new PvaDealsApiError(
      502,
      "PvaDeals API returned invalid JSON",
      502,
    );
  }

  if (!res.ok || raw.success === false) {
    const status = raw.status ?? res.status;
    throw new PvaDealsApiError(
      status,
      raw.message ?? `PvaDeals request failed (${status})`,
      mapHttpStatus(status),
    );
  }

  return raw.data;
}

const OTP_CONTEXT_RE =
  /(?:verification|confirm(?:ation)?|security|access|login|one[- ]?time|auth)\s*code|(?:your\s+)?code\s+is|\bOTP\b|passcode|pin\s+is/i;

/** True when text looks like a phone number, not an SMS OTP line. */
function looksLikePhoneNumber(text: string): boolean {
  const digits = text.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

export function extractVerificationCode(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  if (looksLikePhoneNumber(trimmed)) return "";

  const explicit = [
    /verification\s+code\s+is\s*:?\s*(\d{4,8})/i,
    /confirmation\s+code\s+is\s*:?\s*(\d{4,8})/i,
    /security\s+code\s+is\s*:?\s*(\d{4,8})/i,
    /(?:access|login)\s+code\s+is\s*:?\s*(\d{4,8})/i,
    /code\s+is\s*:?\s*(\d{4,8})/i,
    /(?:your\s+)?code\s*:?\s*(\d{4,8})/i,
    /OTP\s*:?\s*(\d{4,8})/i,
    /passcode\s*:?\s*(\d{4,8})/i,
    /pin\s*:?\s*(\d{4,8})/i,
  ];

  for (const pattern of explicit) {
    const match = trimmed.match(pattern);
    if (match?.[1]) return match[1];
  }

  if (OTP_CONTEXT_RE.test(trimmed)) {
    const loose = trimmed.match(/\b(\d{4,8})\b/);
    if (loose?.[1]) return loose[1];
  }

  return "";
}

/** PvaDeals dashboard shows SMS only when the API reports real delivery. */
export function hasDeliveredSms(req: PvaDealsPurchaseRequest): boolean {
  if (Number(req.messageCounter) > 0) return true;
  if (isSmsCompleted(String(req.status ?? ""))) return true;

  if (Array.isArray(req.codes)) {
    for (const entry of req.codes) {
      if (entry.pin?.trim() || entry.message?.trim()) return true;
    }
  }

  for (const value of [
    req.message,
    req.sms,
    req.lastMessage,
    req.smsMessage,
    req.smsContent,
  ]) {
    if (typeof value === "string" && value.trim()) return true;
  }

  if (Array.isArray(req.messages)) {
    for (const entry of req.messages) {
      if (entry.message?.trim() || entry.text?.trim() || entry.body?.trim()) {
        return true;
      }
    }
  }

  return false;
}

function collectMessageTexts(req: PvaDealsPurchaseRequest): string[] {
  const seen = new Set<string>();
  const texts: string[] = [];

  const add = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    texts.push(trimmed);
  };

  for (const value of [
    req.message,
    req.sms,
    req.lastMessage,
    req.smsMessage,
    req.smsContent,
  ]) {
    if (typeof value === "string") add(value);
  }

  if (Array.isArray(req.messages)) {
    for (const entry of req.messages) {
      for (const value of [entry.message, entry.text, entry.body]) {
        if (typeof value === "string") add(value);
      }
    }
  }

  return texts;
}

function smsCodeFromCodesArray(codes: PvaDealsSmsCode[]): string {
  const sorted = [...codes].reverse();
  for (const entry of sorted) {
    const pin = entry.pin?.trim();
    if (pin && /^\d{4,8}$/.test(pin)) return pin;
    if (pin) {
      const digits = pin.replace(/\D/g, "");
      if (digits.length >= 4 && digits.length <= 8) return digits;
    }
    if (typeof entry.message === "string") {
      const code = extractVerificationCode(entry.message);
      if (code) return code;
    }
  }
  return "";
}

function smsCodeFromRequestCore(req: PvaDealsPurchaseRequest): string {
  if (Array.isArray(req.codes) && req.codes.length > 0) {
    const fromCodes = smsCodeFromCodesArray(req.codes);
    if (fromCodes) return fromCodes;
  }

  for (const text of collectMessageTexts(req)) {
    const code = extractVerificationCode(text);
    if (code) return code;
  }

  return "";
}

/** Extract OTP from PvaDeals request payload (codes[].pin, then SMS text fields only). */
export function smsCodeFromRequest(req: PvaDealsPurchaseRequest): string {
  if (!hasDeliveredSms(req)) return "";
  return smsCodeFromRequestCore(req);
}

/** Alias kept for callers that expect the "deep" entry point. */
export function smsCodeFromRequestDeep(
  req: PvaDealsPurchaseRequest,
): string {
  return smsCodeFromRequest(req);
}

/** True when API marks SMS as received even if message body is nested or oddly shaped. */
export function isSmsCompleted(status: string): boolean {
  return status.trim().toUpperCase() === "COMPLETED";
}

export function isSmsStillWaiting(status: string): boolean {
  const normalized = status.trim().toUpperCase();
  return normalized === "RESERVED" || normalized === "PENDING";
}

export function isTerminalFailure(status: string): boolean {
  const normalized = status.trim().toUpperCase();
  return normalized === "TIMEOUT" || normalized === "FLAGGED";
}
