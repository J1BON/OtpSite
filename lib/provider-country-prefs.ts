import {
  countryCodeInList,
  defaultCountryCode,
  normalizeCountryCode,
  US_COUNTRY_CODE,
  type CountryOption,
} from "@/lib/country-list";

export type ProviderId = "pvadeals" | "durain";

const DEFAULT_SERVICE_NAME_HINT = "triumph";

function countryKey(provider: ProviderId): string {
  return `otp_j1bon_${provider}_last_country`;
}

function serviceKey(provider: ProviderId): string {
  return `otp_j1bon_${provider}_last_service`;
}

export function readProviderLastCountry(provider: ProviderId): string {
  if (typeof window === "undefined") return "";
  try {
    const raw = sessionStorage.getItem(countryKey(provider));
    return raw ? normalizeCountryCode(raw) : "";
  } catch {
    return "";
  }
}

export function writeProviderLastCountry(
  provider: ProviderId,
  code: string,
): void {
  if (typeof window === "undefined") return;
  const norm = normalizeCountryCode(code);
  if (!norm || norm === "*") return;
  try {
    sessionStorage.setItem(countryKey(provider), norm);
  } catch {
    // ignore quota / private mode
  }
}

export function readProviderLastServicePid(provider: ProviderId): string {
  if (typeof window === "undefined") return "";
  try {
    return sessionStorage.getItem(serviceKey(provider))?.trim() ?? "";
  } catch {
    return "";
  }
}

export function writeProviderLastServicePid(
  provider: ProviderId,
  pid: string | number,
): void {
  if (typeof window === "undefined") return;
  const id = String(pid).trim();
  if (!id) return;
  try {
    sessionStorage.setItem(serviceKey(provider), id);
  } catch {
    // ignore
  }
}

export function findServiceByStoredPid<T extends { pid: string | number }>(
  list: T[],
  storedPid: string,
): T | undefined {
  if (!storedPid) return undefined;
  return list.find((s) => String(s.pid) === storedPid);
}

type ServiceRow = { pid: string | number; name: string };

/**
 * Default service: last used (tab memory) → name contains "triumph" → favorite → first row.
 */
export function pickDefaultService<T extends ServiceRow>(
  list: T[],
  options: {
    storedPid?: string;
    favoritePids?: Array<string | number>;
    nameHint?: string;
  },
): T | null {
  if (list.length === 0) return null;

  const stored = options.storedPid?.trim();
  if (stored) {
    const fromStored = findServiceByStoredPid(list, stored);
    if (fromStored) return fromStored;
  }

  const hint = (options.nameHint ?? DEFAULT_SERVICE_NAME_HINT).toLowerCase();
  const byName = list.find((s) => s.name.toLowerCase().includes(hint));
  if (byName) return byName;

  const favSet = new Set(
    (options.favoritePids ?? []).map((id) => String(id)),
  );
  if (favSet.size > 0) {
    const fav = list.find((s) => favSet.has(String(s.pid)));
    if (fav) return fav;
  }

  return list[0] ?? null;
}

/**
 * Country: USA when in stock unless the user explicitly picked another country this session.
 */
export function resolveProviderCountry(
  _provider: ProviderId,
  current: string,
  ordered: CountryOption[],
  honorStored = false,
): string {
  if (ordered.length === 0) return "";

  if (honorStored) {
    const stored = readProviderLastCountry(_provider);
    if (stored && countryCodeInList(stored, ordered)) {
      return stored;
    }
  }

  if (current && countryCodeInList(current, ordered)) {
    return normalizeCountryCode(current);
  }

  const us = ordered.find(
    (c) => c.code === US_COUNTRY_CODE && c.stock > 0,
  );
  if (us) return US_COUNTRY_CODE;

  return defaultCountryCode(ordered);
}
