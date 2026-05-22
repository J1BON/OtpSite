/** Strip to digits only. */
export function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Canonical E.164-ish value for Durian ext_api query params (`pn`, etc.).
 * Accepts numbers the UI may show with spaces or parentheses.
 */
export function phoneForDurianExtApi(
  pn: string,
  countryCode?: string,
): string {
  const raw = pn.trim();
  const d = digitsOnly(raw);
  if (!d) return raw;
  const isUs =
    countryCode?.toLowerCase() === "us" ||
    countryCode?.toLowerCase() === "usa";
  if (raw.startsWith("+")) return `+${d}`;
  if (d.length === 10 && isUs) return `+1${d}`;
  if (d.length === 11 && d.startsWith("1") && isUs) return `+${d}`;
  if (d.length === 10) return d;
  if (d.length === 11 && d.startsWith("1")) return `+${d}`;
  return `+${d}`;
}

/**
 * National-format phone for clipboard (no country code).
 * US/CA: (317) 799-3900 — display may still show +1 (317) 799-3900.
 */
export function phoneCopyValue(phone: string): string {
  const raw = phone.trim();
  const d = digitsOnly(raw);
  if (!d) return raw;

  if (d.length === 11 && d.startsWith("1")) {
    const n = d.slice(1);
    return `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}`;
  }

  if (d.length === 10) {
    return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  }

  const display = formatPhoneDisplay(raw);
  const withoutCountry = display.replace(/^\+\d{1,3}\s+/, "");
  return withoutCountry || display;
}

/**
 * Human-readable phone display.
 * US/CA: +1 (209) 200-3261 · 10-digit: (209) 200-3261
 */
export function formatPhoneDisplay(phone: string): string {
  const raw = phone.trim();
  const d = digitsOnly(raw);
  if (!d) return raw;

  if (d.length === 11 && d.startsWith("1")) {
    const n = d.slice(1);
    return `+1 (${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}`;
  }

  if (d.length === 10) {
    return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  }

  if (d.length === 12 && d.startsWith("44")) {
    const n = d.slice(2);
    return `+44 ${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}`;
  }

  if (d.length === 11 && d.startsWith("44")) {
    const n = d.slice(2);
    return `+44 ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
  }

  if (raw.startsWith("+") && d.length > 10) {
    const national = d.slice(-10);
    const cc = d.slice(0, d.length - 10);
    if (cc === "1") {
      return `+1 (${national.slice(0, 3)}) ${national.slice(3, 6)}-${national.slice(6)}`;
    }
    return `+${cc} ${national.slice(0, 3)} ${national.slice(3, 6)}-${national.slice(6)}`;
  }

  if (d.length > 6) {
    const grouped = d.replace(/(\d{3})(?=\d)/g, "$1 ").trim();
    return raw.startsWith("+") ? `+${grouped}` : grouped;
  }

  return raw;
}

/** Space-group verification codes: 882181 → 882 181 */
export function formatSmsCodeDisplay(code: string): string {
  const digits = digitsOnly(code) || code.trim();
  if (!digits) return code;

  if (digits.length === 6) {
    return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  }
  if (digits.length === 5) {
    return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  }
  if (digits.length === 4) {
    return `${digits.slice(0, 2)} ${digits.slice(2)}`;
  }
  if (digits.length <= 8) {
    const mid = Math.ceil(digits.length / 2);
    return `${digits.slice(0, mid)} ${digits.slice(mid)}`;
  }

  return digits.replace(/(\d{3})(?=\d)/g, "$1 ").trim();
}

/** Raw digits only for copying codes. */
export function smsCodeCopyValue(code: string): string {
  const digits = digitsOnly(code);
  return digits || code.trim();
}

export function formatCredits(n: number): string {
  const amount = Math.round(n * 100) / 100;
  return amount.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatStock(stock: number): string {
  if (stock >= 10_000) return `${Math.round(stock / 1000)}k`;
  return stock.toLocaleString();
}

export function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}
