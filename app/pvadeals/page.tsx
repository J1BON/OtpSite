"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Ban,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Loader2,
  MessageSquare,
  RotateCcw,
  Search,
  LogOut,
  Smartphone,
  Star,
  Wallet,
} from "lucide-react";
import { FavoriteButton } from "@/components/favorite-button";
import { ProviderShell } from "@/components/provider-shell";
import { ThemeToggle } from "@/components/theme-toggle";
import type { Service } from "@/lib/pvadeals/services";
import { usePvadealsFavorites } from "@/lib/hooks/use-pvadeals-favorites";
import {
  formatCountdown,
  formatCredits,
  formatPhoneDisplay,
  formatSmsCodeDisplay,
  formatStock,
  phoneCopyValue,
  smsCodeCopyValue,
} from "@/lib/format";
import { readApiJson } from "@/lib/client-fetch-json";
import {
  fetchWithRetry,
  isBrowserNetworkError,
} from "@/lib/client-fetch-retry";
import { useCountdown } from "@/lib/use-countdown";
import {
  buildCountryList,
  countryDisplayLabel,
  isCountryFavoriteCode,
  normalizeCountryCode,
  syncSelectedCountry,
  US_COUNTRY_CODE,
} from "@/lib/country-list";
import {
  pickDefaultService,
  readProviderLastServicePid,
  resolveProviderCountry,
  writeProviderLastCountry,
  writeProviderLastServicePid,
} from "@/lib/provider-country-prefs";

const PROVIDER = "pvadeals" as const;

/** Fallback client poll if SSE stream drops (server stream polls ~350ms). */
const SMS_FALLBACK_POLL_MS = 1_500;
const NUMBER_TTL_MS = 20 * 60 * 1000;
const SEARCH_DEBOUNCE_MS = 120;
const BALANCE_SYNC_MS = 30_000;
const COUNTRY_SYNC_MS = 45_000;
const SERVICE_SYNC_MS = 30 * 60 * 1000;

type Country = { code: string; stock: number; label?: string };

type Toast = { id: number; message: string };

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export default function HomePage() {
  const [services, setServices] = useState<Service[]>([]);
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [serviceSearch, setServiceSearch] = useState("");
  const [loadingServices, setLoadingServices] = useState(true);
  const [countries, setCountries] = useState<Country[]>([]);
  const [selectedCountry, setSelectedCountry] = useState("");
  const [loadingCountries, setLoadingCountries] = useState(false);
  const [loadingNumber, setLoadingNumber] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState<string | null>(null);
  const [smsCode, setSmsCode] = useState<string | null>(null);
  const [waitingSms, setWaitingSms] = useState(false);
  const [polling, setPolling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [balance, setBalance] = useState<number | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [canReuse, setCanReuse] = useState(false);
  const [canFlag, setCanFlag] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [numberExpiresAt, setNumberExpiresAt] = useState<number | null>(null);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [copiedField, setCopiedField] = useState<"phone" | "code" | null>(null);
  const [showFavoriteServices, setShowFavoriteServices] = useState(false);
  const [servicePickerOpen, setServicePickerOpen] = useState(false);
  const [syncingServices, setSyncingServices] = useState(false);
  const [servicesHint, setServicesHint] = useState<string | null>(null);

  const {
    hydrated: favoritesReady,
    serviceIds: favoriteServiceIds,
    countryCodes: favoriteCountryCodes,
    toggleService: toggleFavoriteService,
    toggleCountry: toggleFavoriteCountry,
    isServiceFavorite,
    isCountryFavorite,
  } = usePvadealsFavorites();

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const smsStreamRef = useRef<EventSource | null>(null);
  const pollAbortRef = useRef<AbortController | null>(null);
  const smsDeliveredRef = useRef(false);
  const toastId = useRef(0);
  const expiryNotified = useRef(false);
  const countryFetchGen = useRef(0);
  const countriesPidRef = useRef<string | null>(null);
  /** Last non-empty country list per service — used to avoid dropping US on flaky quiet refreshes. */
  const lastCountriesSnapshotRef = useRef<{
    pid: string;
    rows: Country[];
  } | null>(null);
  const favoriteCountryCodesRef = useRef(favoriteCountryCodes);
  const favoriteServiceIdsRef = useRef(favoriteServiceIds);
  const favoritesReadyRef = useRef(favoritesReady);
  const [countrySelectKey, setCountrySelectKey] = useState(0);
  const userPickedCountryRef = useRef(false);
  const prevServicePidRef = useRef<string | null>(null);

  useEffect(() => {
    if (selectedService?.pid) {
      writeProviderLastServicePid(PROVIDER, selectedService.pid);
    }
  }, [selectedService?.pid]);

  useEffect(() => {
    favoriteCountryCodesRef.current = favoriteCountryCodes;
    favoriteServiceIdsRef.current = favoriteServiceIds;
    favoritesReadyRef.current = favoritesReady;
  }, [favoriteCountryCodes, favoriteServiceIds, favoritesReady]);
  const secondsLeft = useCountdown(numberExpiresAt);

  const showToast = useCallback((message: string) => {
    const id = ++toastId.current;
    setToasts((prev) => [...prev, { id, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  const resetOrder = useCallback(() => {
    setPhoneNumber(null);
    setRequestId(null);
    setCanReuse(false);
    setCanFlag(false);
    smsDeliveredRef.current = false;
    setSmsCode(null);
    setWaitingSms(false);
    setPolling(false);
    setNumberExpiresAt(null);
    smsStreamRef.current?.close();
    smsStreamRef.current = null;
    pollAbortRef.current?.abort();
    pollAbortRef.current = null;
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(
      () => setDebouncedSearch(serviceSearch.trim().toLowerCase()),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(t);
  }, [serviceSearch]);

  const loadServices = useCallback(
    async (options?: { refresh?: boolean; quiet?: boolean }): Promise<number> => {
      if (!options?.quiet) {
        setLoadingServices(true);
      }

      try {
        const url = options?.refresh
          ? "/api/pvadeals/services?refresh=1"
          : "/api/pvadeals/services";
        const res = await fetchWithRetry(url, { credentials: "include" });
        const body = (await readApiJson(res)) as {
          error?: string;
          services?: Service[];
          setupHint?: string;
        };

        if (!res.ok) {
          throw new Error(body.error ?? "Failed to load services");
        }

        const list: Service[] = body.services ?? [];
        setServices(list);
        setServicesHint(
          list.length === 0 && typeof body.setupHint === "string"
            ? body.setupHint
            : null,
        );

        if (list.length > 0) {
          setSelectedService((prev) => {
            if (prev && list.some((s) => s.pid === prev.pid)) return prev;
            return (
              pickDefaultService(list, {
                storedPid: readProviderLastServicePid(PROVIDER),
                favoritePids: favoritesReadyRef.current
                  ? favoriteServiceIdsRef.current
                  : [],
                nameHint: "triumph",
              }) ?? null
            );
          });
        }

        return list.length;
      } catch (e) {
        if (!options?.quiet) {
          setServicesHint(null);
          setError(e instanceof Error ? e.message : "Failed to load services");
          setServices([]);
          setSelectedService(null);
        }
        return 0;
      } finally {
        if (!options?.quiet) {
          setLoadingServices(false);
        }
      }
    },
    [],
  );

  const syncServicesFromApi = useCallback(async () => {
    setSyncingServices(true);
    setError(null);
    try {
      const res = await fetch("/api/pvadeals/services/sync", {
        method: "POST",
        credentials: "include",
      });
      const body = (await readApiJson(res)) as {
        error?: string;
        count?: number;
      };
      if (!res.ok) {
        throw new Error(body.error ?? "Failed to sync services from PvaDeals");
      }
      showToast(`Synced ${body.count ?? 0} services`);
      await loadServices({ refresh: true });
    } catch (e) {
      const recovered = await loadServices({ quiet: true });
      if (recovered > 0) {
        setError(null);
        showToast(
          "Live sync failed, but a saved service list is still available.",
        );
      } else {
        setError(e instanceof Error ? e.message : "Service sync failed");
      }
    } finally {
      setSyncingServices(false);
    }
  }, [loadServices, showToast]);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const count = await loadServices();
      if (cancelled || count > 0) return;
      // Delay auto-sync so the page can render; user can also tap Sync manually.
      await new Promise((r) => setTimeout(r, 800));
      if (cancelled) return;
      await syncServicesFromApi();
      if (!cancelled) await loadServices({ refresh: true });
    })();

    const id = setInterval(
      () => void loadServices({ refresh: true, quiet: true }),
      SERVICE_SYNC_MS,
    );

    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [loadServices, syncServicesFromApi]);

  const loadBalance = useCallback(async () => {
    try {
      const res = await fetchWithRetry("/api/pvadeals/account");
      const body = (await readApiJson(res)) as { balance?: number };
      if (res.ok && typeof body.balance === "number") {
        setBalance(body.balance);
      }
    } catch {
      // balance sync is optional
    }
  }, []);

  useEffect(() => {
    void loadBalance();
    const id = setInterval(() => void loadBalance(), BALANCE_SYNC_MS);
    return () => clearInterval(id);
  }, [loadBalance]);

  const searchQuery = debouncedSearch;

  const filteredServices = useMemo(() => {
    if (!searchQuery) return [];
    return services.filter(
      (s) =>
        s.name.toLowerCase().includes(searchQuery) ||
        String(s.pid).includes(searchQuery),
    );
  }, [services, searchQuery]);

  const favoriteServices = useMemo(() => {
    if (!favoritesReady) return [];
    return services.filter((s) => favoriteServiceIds.includes(s.pid));
  }, [services, favoriteServiceIds, favoritesReady]);

  const pickerServices = useMemo(() => {
    if (searchQuery) return filteredServices.slice(0, 100);
    if (favoriteServices.length > 0) return favoriteServices.slice(0, 50);
    return services.slice(0, 40);
  }, [searchQuery, filteredServices, favoriteServices, services]);

  const showServicePicker =
    servicePickerOpen || Boolean(searchQuery) || serviceSearch.trim().length > 0;

  useEffect(() => {
    if (loadingServices || selectedService || !favoritesReady) return;
    if (favoriteServices.length > 0) {
      setSelectedService(favoriteServices[0]);
      setShowFavoriteServices(true);
    }
  }, [loadingServices, selectedService, favoritesReady, favoriteServices]);

  const countryOptions = useMemo(
    () =>
      buildCountryList(
        countries,
        favoritesReady ? favoriteCountryCodes : [],
      ),
    [countries, favoriteCountryCodes, favoritesReady],
  );

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  };

  useEffect(() => {
    if (!searchQuery || filteredServices.length === 0) return;
    if (filteredServices.some((s) => s.pid === selectedService?.pid)) return;
    setSelectedService(filteredServices[0]);
  }, [searchQuery, filteredServices, selectedService]);

  useEffect(() => {
    if (secondsLeft === 0 && phoneNumber && !smsCode && !expiryNotified.current) {
      expiryNotified.current = true;
      showToast("Number expired — release or get a new one");
    }
    if (secondsLeft !== 0 && secondsLeft !== null) {
      expiryNotified.current = false;
    }
  }, [secondsLeft, phoneNumber, smsCode, showToast]);

  const applyCountryList = useCallback(
    (
      list: Country[],
      pid: string,
      options?: { keepSelection?: boolean },
    ) => {
      const normalized = list.map((c) => ({
        ...c,
        code: normalizeCountryCode(c.code),
      }));

      countriesPidRef.current = pid;
      setCountries(normalized);
      if (normalized.length > 0) {
        lastCountriesSnapshotRef.current = { pid, rows: normalized };
      }

      const favCodes = favoritesReadyRef.current
        ? favoriteCountryCodesRef.current
        : [];
      const ordered = buildCountryList(normalized, favCodes);
      setSelectedCountry((prev) => {
        const honorStored = userPickedCountryRef.current;
        const next = options?.keepSelection
          ? honorStored
            ? syncSelectedCountry(prev, ordered)
            : resolveProviderCountry(PROVIDER, prev, ordered, false)
          : resolveProviderCountry(PROVIDER, prev, ordered, honorStored);
        if (next) writeProviderLastCountry(PROVIDER, next);
        return next;
      });
    },
    [],
  );

  const loadCountries = useCallback(
    async (pid: string, options?: { quiet?: boolean }) => {
      const fetchGen = ++countryFetchGen.current;

      if (!options?.quiet) {
        setLoadingCountries(true);
        setError(null);
      }

      try {
        const refresh = options?.quiet ? "" : "&refresh=1";
        const res = await fetchWithRetry(
          `/api/pvadeals/countries?pid=${pid}${refresh}&_=${Date.now()}`,
        );
        const body = (await readApiJson(res)) as {
          error?: string;
          countries?: Country[];
        };

        if (fetchGen !== countryFetchGen.current) return;
        if (countriesPidRef.current !== pid) return;

        if (!res.ok) {
          throw new Error(body.error ?? "Failed to load countries");
        }

        let list: Country[] = body.countries ?? [];

        if (
          options?.quiet &&
          list.length > 0 &&
          !list.some((c) => normalizeCountryCode(c.code) === US_COUNTRY_CODE)
        ) {
          const snap = lastCountriesSnapshotRef.current;
          const prevUs =
            snap?.pid === pid
              ? snap.rows.find(
                  (c) => normalizeCountryCode(c.code) === US_COUNTRY_CODE,
                )
              : undefined;
          if (prevUs) {
            list = [...list, prevUs];
          }
        }

        if (list.length === 0 && options?.quiet) {
          return;
        }

        applyCountryList(list, pid, { keepSelection: options?.quiet });
      } catch (e) {
        if (fetchGen !== countryFetchGen.current) return;
        if (!options?.quiet) {
          setError(
            isBrowserNetworkError(e)
              ? "Network error while loading countries — retry in a moment."
              : e instanceof Error
                ? e.message
                : "Failed to load countries",
          );
        }
      } finally {
        if (
          !options?.quiet &&
          fetchGen === countryFetchGen.current
        ) {
          setLoadingCountries(false);
        }
      }
    },
    [applyCountryList],
  );

  const selectedServicePid = selectedService?.pid ?? null;

  useEffect(() => {
    if (!selectedServicePid) {
      prevServicePidRef.current = null;
      setCountries([]);
      setSelectedCountry("");
      return;
    }

    const serviceChanged =
      prevServicePidRef.current != null &&
      prevServicePidRef.current !== selectedServicePid;
    prevServicePidRef.current = selectedServicePid;

    countryFetchGen.current += 1;
    countriesPidRef.current = selectedServicePid;

    if (serviceChanged) {
      userPickedCountryRef.current = false;
      lastCountriesSnapshotRef.current = null;
      setCountries([]);
      setSelectedCountry("");
      setCountrySelectKey((k) => k + 1);
      resetOrder();
      void loadCountries(selectedServicePid);
      return;
    }

    void loadCountries(selectedServicePid, {
      quiet: countries.length > 0,
    });
  }, [selectedServicePid, loadCountries, resetOrder, countries.length]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible" || !selectedServicePid) {
        return;
      }
      void loadCountries(selectedServicePid, { quiet: true });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [selectedServicePid, loadCountries]);

  useEffect(() => {
    if (!selectedServicePid || loadingNumber || phoneNumber) return;
    const id = setInterval(
      () => void loadCountries(selectedServicePid, { quiet: true }),
      COUNTRY_SYNC_MS,
    );
    return () => clearInterval(id);
  }, [selectedServicePid, loadingNumber, phoneNumber, loadCountries]);

  const stopSmsWatchers = useCallback(() => {
    smsStreamRef.current?.close();
    smsStreamRef.current = null;
    pollAbortRef.current?.abort();
    pollAbortRef.current = null;
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const deliverSmsCode = useCallback(
    (raw: string) => {
      if (smsDeliveredRef.current) return;
      smsDeliveredRef.current = true;
      const code = smsCodeCopyValue(String(raw));
      setSmsCode(code);
      setWaitingSms(false);
      setError(null);
      setPolling(false);
      stopSmsWatchers();
      void copyText(code).then((ok) => {
        if (ok) {
          setCopiedField("code");
          showToast("Code received and copied");
          setTimeout(() => setCopiedField(null), 2000);
        }
      });
    },
    [showToast, stopSmsWatchers],
  );

  const checkSms = useCallback(async () => {
    if (!requestId || smsDeliveredRef.current) return;

    pollAbortRef.current?.abort();
    const ac = new AbortController();
    pollAbortRef.current = ac;
    setPolling(true);

    try {
      const params = new URLSearchParams({ requestId });
      const res = await fetch(`/api/pvadeals/checkSms?${params}`, {
        cache: "no-store",
        credentials: "include",
        signal: ac.signal,
      });
      const body = (await readApiJson(res)) as {
        error?: string;
        pending?: boolean;
        code?: string | number;
        allowReuse?: boolean;
        allowFlag?: boolean;
        status?: string;
        turbo?: boolean;
      };

      if (typeof body.allowReuse === "boolean") {
        setCanReuse(body.allowReuse);
      } else if (body.status?.toUpperCase() === "COMPLETED") {
        setCanReuse(true);
      }
      if (typeof body.allowFlag === "boolean") {
        setCanFlag(body.allowFlag);
      }

      if (body.code) {
        deliverSmsCode(String(body.code));
        return;
      }

      if (res.status === 202 || body.pending) {
        setWaitingSms(true);
        setError(null);
        if (body.turbo) setPolling(true);
        return;
      }

      if (!res.ok) {
        const transient =
          res.status === 202 ||
          res.status === 429 ||
          res.status === 502 ||
          res.status === 504;
        if (transient || body.pending) {
          setWaitingSms(true);
          setError(null);
          return;
        }
        setWaitingSms(false);
        setPolling(false);
        if (body.error) setError(body.error);
        return;
      }
      setError(null);
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      if (isBrowserNetworkError(e)) {
        setWaitingSms(true);
        setError(null);
        return;
      }
      setWaitingSms(true);
      setError(
        e instanceof Error ? e.message : "Could not reach SMS check API",
      );
    } finally {
      if (!smsDeliveredRef.current) setPolling(false);
    }
  }, [requestId, deliverSmsCode]);

  const startFallbackPoll = useCallback(() => {
    if (pollRef.current || smsDeliveredRef.current) return;
    void checkSms();
    pollRef.current = setInterval(() => {
      void checkSms();
    }, SMS_FALLBACK_POLL_MS);
  }, [checkSms]);

  useEffect(() => {
    if (!requestId || smsCode) return;

    smsDeliveredRef.current = false;
    setWaitingSms(true);
    setPolling(true);

    const params = new URLSearchParams({ requestId });
    const es = new EventSource(`/api/pvadeals/sms-stream?${params}`);
    smsStreamRef.current = es;

    es.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as {
          type?: string;
          code?: string;
          error?: string;
          allowReuse?: boolean;
          allowFlag?: boolean;
          turbo?: boolean;
          status?: string;
        };

        if (typeof data.allowReuse === "boolean") {
          setCanReuse(data.allowReuse);
        }
        if (typeof data.allowFlag === "boolean") {
          setCanFlag(data.allowFlag);
        }

        if (data.type === "code" && data.code) {
          deliverSmsCode(data.code);
          es.close();
          return;
        }

        if (data.type === "error" && data.error) {
          const terminal =
            /expired|flagged|cancelled/i.test(data.error) &&
            !/slow|timeout|try again/i.test(data.error);
          if (terminal) {
            setError(data.error);
            setWaitingSms(false);
            setPolling(false);
            es.close();
            return;
          }
          setError(null);
          setWaitingSms(true);
          es.close();
          startFallbackPoll();
          return;
        }

        if (data.type === "timeout") {
          es.close();
          startFallbackPoll();
          return;
        }

        if (data.type === "pending") {
          setWaitingSms(true);
          if (data.turbo) setPolling(true);
        }
      } catch {
        // ignore malformed SSE chunk
      }
    };

    es.onerror = () => {
      es.close();
      smsStreamRef.current = null;
      if (!smsDeliveredRef.current) {
        setPolling(true);
        startFallbackPoll();
      }
    };

    return () => {
      es.close();
      smsStreamRef.current = null;
      pollAbortRef.current?.abort();
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [
    requestId,
    smsCode,
    deliverSmsCode,
    startFallbackPoll,
  ]);

  useEffect(() => {
    const onVisible = () => {
      if (
        document.visibilityState === "visible" &&
        requestId &&
        !smsCode &&
        !smsDeliveredRef.current
      ) {
        void checkSms();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [requestId, smsCode, checkSms]);

  const handleGetNumber = async () => {
    if (!selectedService) {
      setError("Please select a service");
      return;
    }

    const cuy = countryOptions.some((c) => c.code === selectedCountry)
      ? selectedCountry
      : "";
    if (!cuy) {
      setError("Please select a country");
      return;
    }

    setLoadingNumber(true);
    setError(null);

    if (requestId) {
      try {
        const releaseRes = await fetchWithRetry("/api/pvadeals/release", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ requestId }),
        });
        if (releaseRes.ok) {
          if (pollRef.current) {
            clearInterval(pollRef.current);
            pollRef.current = null;
          }
          setPhoneNumber(null);
          setRequestId(null);
          setCanReuse(false);
          setSmsCode(null);
          setWaitingSms(false);
          setNumberExpiresAt(null);
        }
      } catch {
        // continue — user may be replacing an expired order
      }
    }

    try {
      const params = new URLSearchParams({
        pid: String(selectedService.pid),
      });
      if (cuy !== "*") {
        params.set("cuy", cuy);
      }

      const res = await fetchWithRetry(`/api/pvadeals/getNumber?${params}`);
      const body = (await readApiJson(res)) as {
        error?: string;
        phoneNumber?: string;
        apiPn?: string;
        requestId?: string;
        expiresAt?: number;
        allowReuse?: boolean;
        allowFlag?: boolean;
      };

      if (!res.ok) {
        throw new Error(body.error ?? "Failed to get number");
      }

      const apiPn =
        typeof body.apiPn === "string" && body.apiPn
          ? body.apiPn
          : typeof body.phoneNumber === "string"
            ? body.phoneNumber
            : "";
      if (!apiPn) {
        throw new Error("Invalid response: missing phone number");
      }

      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
      const rid =
        typeof body.requestId === "string" && body.requestId
          ? body.requestId
          : null;
      if (!rid) {
        throw new Error("Invalid response: missing request ID");
      }

      smsDeliveredRef.current = false;
      setSmsCode(null);
      setWaitingSms(false);
      setPhoneNumber(apiPn);
      setRequestId(rid);
      setCanReuse(body.allowReuse === true);
      setCanFlag(body.allowFlag !== false);
      const expiresAt =
        typeof body.expiresAt === "number" && Number.isFinite(body.expiresAt)
          ? body.expiresAt
          : Date.now() + NUMBER_TTL_MS;
      setNumberExpiresAt(expiresAt);
      void loadBalance();
    } catch (e) {
      setError(
        isBrowserNetworkError(e)
          ? "Network error — check connection or wait for the host to wake up, then try again."
          : e instanceof Error
            ? e.message
            : "Failed to get new number",
      );
    } finally {
      setLoadingNumber(false);
    }
  };

  const handleStartOver = async () => {
    if (!requestId) {
      resetOrder();
      setError(null);
      return;
    }
    setActionLoading(true);
    setError(null);
    try {
      const res = await fetchWithRetry("/api/pvadeals/blacklist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId }),
      });
      const body = (await readApiJson(res)) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Flag failed");
      showToast("Number flagged");
      resetOrder();
      void loadBalance();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Flag failed");
    } finally {
      setActionLoading(false);
    }
  };

  const handleReactivate = async () => {
    if (!requestId) return;
    setActionLoading(true);
    setError(null);
    try {
      const res = await fetchWithRetry("/api/pvadeals/reuse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId }),
      });
      const body = (await readApiJson(res)) as {
        error?: string;
        allowReuse?: boolean;
        expiresAt?: number;
        requestId?: string;
      };
      if (!res.ok) {
        const msg = body.error ?? "Reactivate failed";
        if (msg.toLowerCase().includes("reuse") || msg.includes("422")) {
          throw new Error(
            "Reactivate not available yet — wait for the first SMS, then try again.",
          );
        }
        throw new Error(msg);
      }

      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
      smsDeliveredRef.current = false;
      setSmsCode(null);
      setWaitingSms(true);
      setCanReuse(body.allowReuse === true);
      if (typeof body.requestId === "string" && body.requestId) {
        setRequestId(body.requestId);
      }
      if (
        typeof body.expiresAt === "number" &&
        Number.isFinite(body.expiresAt)
      ) {
        setNumberExpiresAt(body.expiresAt);
      }
      showToast("Number reactivated — waiting for SMS");
      void checkSms();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reactivate failed");
    } finally {
      setActionLoading(false);
    }
  };

  const handleFlagNumber = async () => {
    if (!requestId) return;
    setActionLoading(true);
    setError(null);
    try {
      const res = await fetchWithRetry("/api/pvadeals/blacklist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId }),
      });
      const body = (await readApiJson(res)) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Flag failed");
      showToast("Number flagged");
      resetOrder();
      void loadBalance();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Flag failed");
    } finally {
      setActionLoading(false);
    }
  };

  const handleCopy = async (
    raw: string,
    label: string,
    field: "phone" | "code",
  ) => {
    const text = field === "phone" ? phoneCopyValue(raw) : smsCodeCopyValue(raw);
    const ok = await copyText(text);
    if (ok) {
      setCopiedField(field);
      showToast(`${label} copied`);
      setTimeout(() => setCopiedField(null), 2000);
    } else {
      setError("Could not copy to clipboard");
    }
  };

  const phoneDisplay = phoneNumber ? formatPhoneDisplay(phoneNumber) : "";
  const codeDisplay = smsCode ? formatSmsCodeDisplay(smsCode) : "";

  /** Locked while an active phone order is in progress */
  const orderLocked = loadingNumber || Boolean(phoneNumber);
  const canPickService = !orderLocked && !loadingServices;

  const activeCountryCode = countryOptions.some((c) => c.code === selectedCountry)
    ? selectedCountry
    : "";

  const selectedCountryRow = countryOptions.find(
    (c) => c.code === activeCountryCode,
  );
  const countryHasStock = (selectedCountryRow?.stock ?? 0) > 0;

  const canSubmitOrder =
    !loadingNumber &&
    !loadingServices &&
    Boolean(selectedService) &&
    Boolean(activeCountryCode) &&
    countryHasStock &&
    countryOptions.length > 0 &&
    !(loadingCountries && countryOptions.length === 0);

  return (
    <ProviderShell provider="pvadeals">
      {/* Header */}
      <header className="relative mb-8 text-center">
        <ThemeToggle className="absolute left-0 top-0" />
        <button
          type="button"
          className="btn btn-ghost btn-sm absolute right-0 top-0 rounded-lg text-base-content/50"
          aria-label="Log out"
          onClick={() => void handleLogout()}
        >
          <LogOut className="h-4 w-4" />
        </button>
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-base-300 bg-base-100 shadow-sm">
          <MessageSquare className="h-6 w-6 text-primary" strokeWidth={1.75} />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-base-content">
          PvaDeals
        </h1>
        <p className="mt-1 text-sm text-base-content/60">
          STR numbers · live stock from PvaDeals API
        </p>
        {balance !== null && (
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-base-300 bg-base-100 px-3 py-1 text-sm font-medium text-base-content">
            <Wallet className="h-4 w-4 text-primary" />
            {formatCredits(balance)} credits
          </p>
        )}
      </header>

      {/* Form card */}
      <section className="card border border-base-300/80 bg-base-100 shadow-sm">
        <div className="card-body gap-5 p-5 sm:p-6">
          <h2 className="text-xs font-medium uppercase tracking-widest text-base-content/50">
            New order
          </h2>

          {/* Service */}
          <div className="form-control w-full">
            <div className="label flex-wrap gap-2 py-0 pb-2">
              <label className="label-text text-sm font-medium" htmlFor="service-search">
                Service
              </label>
              <div className="flex items-center gap-2">
                {!loadingServices && favoriteServices.length > 0 && (
                  <button
                    type="button"
                    className={`btn btn-xs rounded-lg ${
                      showFavoriteServices ? "btn-warning" : "btn-ghost"
                    }`}
                    onClick={() => setShowFavoriteServices((v) => !v)}
                  >
                    <Star
                      className="h-3 w-3"
                      fill={showFavoriteServices ? "currentColor" : "none"}
                    />
                    Favorites ({favoriteServices.length})
                  </button>
                )}
                {!loadingServices && services.length > 0 && (
                  <span className="label-text-alt text-base-content/50">
                    {searchQuery
                      ? `${filteredServices.length} of ${services.length} match`
                      : `${services.length} available`}
                  </span>
                )}
              </div>
            </div>
            <div className="relative mb-2 flex gap-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-base-content/40" />
              <input
                id="service-search"
                type="search"
                placeholder="Search by name (e.g. Microsoft, Amazon)…"
                className="input input-bordered min-w-0 flex-1 rounded-xl border-base-300 bg-base-100 pl-10 text-base focus:outline-none focus:border-primary/40"
                value={serviceSearch}
                disabled={!canPickService}
                onFocus={() => setServicePickerOpen(true)}
                onBlur={() => {
                  setTimeout(() => setServicePickerOpen(false), 150);
                }}
                onChange={(e) => {
                  setServiceSearch(e.target.value);
                  setServicePickerOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && filteredServices[0]) {
                    e.preventDefault();
                    setSelectedService(filteredServices[0]);
                    setServiceSearch("");
                  }
                }}
              />
              {selectedService && (
                <FavoriteButton
                  active={isServiceFavorite(selectedService.pid)}
                  label={
                    isServiceFavorite(selectedService.pid)
                      ? "Remove service from favorites"
                      : "Add service to favorites"
                  }
                  disabled={!canPickService}
                  onToggle={() => {
                    const wasFav = isServiceFavorite(selectedService.pid);
                    toggleFavoriteService(selectedService.pid);
                    showToast(
                      wasFav ? "Removed from favorites" : "Added to favorites",
                    );
                  }}
                />
              )}
            </div>
            {showFavoriteServices &&
              !serviceSearch.trim() &&
              !loadingServices && (
                <ul className="mb-2 max-h-40 overflow-y-auto rounded-xl border border-warning/30 bg-warning/5">
                  {favoriteServices.map((s) => (
                    <li key={s.pid}>
                      <div
                        role="button"
                        tabIndex={0}
                        className={`flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-base-200 ${
                          selectedService?.pid === s.pid ? "bg-primary/10" : ""
                        }`}
                        onClick={() => setSelectedService(s)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedService(s);
                          }
                        }}
                      >
                        <FavoriteButton
                          active
                          label="Remove from favorites"
                          onToggle={() => toggleFavoriteService(s.pid)}
                        />
                        <span className="min-w-0 flex-1 font-medium">{s.name}</span>
                        <span className="shrink-0 text-xs text-base-content/50">
                          ID {s.pid}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            {showServicePicker && !loadingServices && !syncingServices && (
              <ul
                className="mb-2 max-h-52 overflow-y-auto rounded-xl border border-base-300 bg-base-100 shadow-sm"
                role="listbox"
                aria-label="Search results"
              >
                {!searchQuery && favoriteServices.length === 0 && (
                  <li className="border-b border-base-300 px-3 py-2 text-xs text-base-content/50">
                    Popular services — type to search all {services.length}
                  </li>
                )}
                {services.length === 0 ? (
                  <li className="space-y-2 px-3 py-3 text-sm text-base-content/60">
                    <p>Service list not loaded yet.</p>
                    {servicesHint && <p className="text-xs">{servicesHint}</p>}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm rounded-lg"
                      disabled={syncingServices}
                      onClick={() => void syncServicesFromApi()}
                    >
                      {syncingServices ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Syncing…
                        </>
                      ) : (
                        "Sync services from PvaDeals"
                      )}
                    </button>
                  </li>
                ) : searchQuery && filteredServices.length === 0 ? (
                  <li className="px-3 py-3 text-sm text-base-content/50">
                    No services match &ldquo;{serviceSearch.trim()}&rdquo;
                  </li>
                ) : (
                  pickerServices.map((s) => (
                    <li
                      key={s.pid}
                      role="option"
                      aria-selected={selectedService?.pid === s.pid}
                    >
                      <div className="flex w-full items-center gap-1">
                        <button
                          type="button"
                          className={`min-w-0 flex-1 px-2 py-2.5 text-left text-sm hover:bg-base-200 ${
                            selectedService?.pid === s.pid ? "bg-primary/10" : ""
                          }`}
                          onClick={() => {
                            setSelectedService(s);
                            setServiceSearch("");
                          }}
                        >
                          <span className="font-medium">{s.name}</span>
                          <span className="ml-2 shrink-0 text-xs text-base-content/50">
                            ID {s.pid}
                            {s.cost != null ? ` · ${s.cost} cr` : ""}
                          </span>
                        </button>
                        <FavoriteButton
                          active={isServiceFavorite(s.pid)}
                          label={
                            isServiceFavorite(s.pid)
                              ? "Remove from favorites"
                              : "Add to favorites"
                          }
                          onToggle={() => toggleFavoriteService(s.pid)}
                        />
                      </div>
                    </li>
                  ))
                )}
                {searchQuery && filteredServices.length > 100 && (
                  <li className="border-t border-base-300 px-3 py-2 text-xs text-base-content/50">
                    Showing 100 of {filteredServices.length} matches — refine your search
                  </li>
                )}
              </ul>
            )}
            {!loadingServices && services.length === 0 && servicesHint && (
              <div className="alert alert-warning mt-2 rounded-xl py-3 text-sm shadow-none">
                <span>{servicesHint}</span>
              </div>
            )}
            {!loadingServices && services.length === 0 && (
              <button
                type="button"
                className="btn btn-outline btn-sm mt-2 w-full rounded-xl"
                disabled={syncingServices}
                onClick={() => void syncServicesFromApi()}
              >
                {syncingServices ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Syncing from PvaDeals…
                  </>
                ) : (
                  "Sync services from PvaDeals"
                )}
              </button>
            )}
            {!loadingServices && services.length > 0 && (
              <div className="relative mt-1">
                <select
                  className="select select-bordered select-sm w-full rounded-xl border-base-300 text-sm"
                  value={selectedService?.pid ?? ""}
                  disabled={!canPickService}
                  onChange={(e) => {
                    const pid = e.target.value.trim();
                    if (!pid) {
                      setSelectedService(null);
                      return;
                    }
                    const svc = services.find((s) => s.pid === pid);
                    if (svc) setSelectedService(svc);
                  }}
                >
                  <option value="">Or browse from list…</option>
                  {favoriteServices.length > 0 && (
                    <optgroup label="★ Favorites">
                      {favoriteServices.map((s) => (
                        <option key={`sel-fav-${s.pid}`} value={s.pid}>
                          {s.name} · {s.pid}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Services">
                    {(searchQuery
                      ? filteredServices.slice(0, 200)
                      : services.slice(0, 200)
                    ).map((s) => (
                      <option key={`sel-${s.pid}`} value={s.pid}>
                        {s.name} · {s.pid}
                      </option>
                    ))}
                  </optgroup>
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-base-content/40" />
              </div>
            )}
            {selectedService && !searchQuery && (
              <p className="mb-2 text-sm text-base-content/70">
                Selected:{" "}
                <span className="font-medium text-base-content">
                  {selectedService.name}
                </span>
                <span className="text-base-content/50">
                  {" "}
                  · ID {selectedService.pid}
                  {selectedService.cost != null
                    ? ` · $${selectedService.cost}`
                    : ""}
                </span>
              </p>
            )}
            {!selectedService && !loadingServices && (
              <p className="mb-2 text-sm text-amber-700/80">
                Tap the search box to pick a service, or use the list below.
              </p>
            )}
            {loadingServices && (
              <p className="mt-2 flex items-center gap-2 text-xs text-base-content/50">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Loading services from PvaDeals…
              </p>
            )}
          </div>

          {/* Country */}
          <div className="form-control w-full">
            <label
              className="label flex-wrap gap-2 py-0 pb-2"
              htmlFor="pvadeals-country"
            >
              <span className="label-text text-sm font-medium">Country</span>
              {selectedCountry && selectedCountry !== "*" && (
                <span className="label-text-alt text-base-content/50">
                  {isCountryFavorite(selectedCountry) ? "★ Favorite" : "Tap ★ to save"}
                </span>
              )}
            </label>
            <div className="flex gap-1">
              <div className="relative min-w-0 flex-1">
              <select
                key={`pvadeals-country-${selectedServicePid ?? "none"}-${countrySelectKey}`}
                id="pvadeals-country"
                name="pvadeals-country"
                autoComplete="off"
                className="select select-bordered w-full appearance-none rounded-xl border-base-300 bg-base-100 pr-10 text-base focus:outline-none focus:border-primary/40 disabled:opacity-50"
                value={
                  countryOptions.some((c) => c.code === selectedCountry)
                    ? selectedCountry
                    : ""
                }
                disabled={
                  orderLocked ||
                  !selectedService ||
                  (loadingCountries && countryOptions.length === 0) ||
                  countryOptions.length === 0
                }
                onChange={(e) => {
                  const code = e.target.value;
                  userPickedCountryRef.current = true;
                  writeProviderLastCountry(PROVIDER, code);
                  setSelectedCountry(code);
                }}
              >
                {loadingCountries && countryOptions.length === 0 && (
                  <option value="">Loading countries…</option>
                )}
                {!loadingCountries && countryOptions.length === 0 && (
                  <option value="">No stock available</option>
                )}
                {countryOptions.map((c) => {
                  const starred =
                    favoritesReady &&
                    isCountryFavoriteCode(c.code, favoriteCountryCodes);
                  return (
                    <option key={c.code} value={c.code}>
                      {starred ? "★ " : ""}
                      {countryDisplayLabel(c)} · {formatStock(c.stock)} in stock
                    </option>
                  );
                })}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-base-content/40" />
              </div>
              {selectedCountry && selectedCountry !== "*" && (
                <FavoriteButton
                  active={isCountryFavorite(selectedCountry)}
                  label={
                    isCountryFavorite(selectedCountry)
                      ? "Remove country from favorites"
                      : "Add country to favorites"
                  }
                  disabled={orderLocked || loadingCountries || !selectedService}
                  onToggle={() => {
                    const wasFav = isCountryFavorite(selectedCountry);
                    toggleFavoriteCountry(selectedCountry);
                    showToast(
                      wasFav
                        ? "Country removed from favorites"
                        : "Country saved to favorites",
                    );
                  }}
                />
              )}
            </div>
          </div>

          {error && (
            <div className="alert alert-error rounded-xl py-3 text-sm shadow-none">
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            className="btn btn-primary h-12 w-full rounded-xl text-base font-medium shadow-sm"
            disabled={!canSubmitOrder}
            onClick={() => void handleGetNumber()}
          >
            {loadingNumber ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                Getting new number…
              </>
            ) : (
              <>
                <Smartphone className="h-5 w-5" />
                New number
              </>
            )}
          </button>

          {phoneNumber && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-outline btn-sm flex-1 rounded-xl border-base-300"
                disabled={actionLoading}
                title={
                  canReuse || smsCode
                    ? "Reuse this number for another SMS"
                    : "Available after the first SMS is received"
                }
                onClick={() => void handleReactivate()}
              >
                <RotateCcw
                  className={`h-4 w-4 ${!canReuse && !smsCode ? "opacity-40" : ""}`}
                />
                Reactivate
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm flex-1 rounded-xl border-warning/40 text-warning"
                disabled={actionLoading || !canFlag}
                title={
                  canFlag
                    ? "Cancel number and request refund (if eligible)"
                    : "Not allowed by PvaDeals for this order (usually after SMS was received)"
                }
                onClick={() => void handleFlagNumber()}
              >
                <Ban className={`h-4 w-4 ${!canFlag ? "opacity-40" : ""}`} />
                Flag number
              </button>
            </div>
          )}

          {phoneNumber && !smsCode && (
            <button
              type="button"
              className="btn btn-ghost btn-sm rounded-lg text-base-content/60"
              disabled={actionLoading}
              onClick={() => void handleStartOver()}
            >
              Start over
            </button>
          )}
        </div>
      </section>

      {/* Active order */}
      {phoneNumber && (
        <section className="card mt-5 border border-base-300/80 bg-base-100 shadow-sm">
          <div className="card-body gap-4 p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-medium uppercase tracking-widest text-base-content/50">
                Active order
              </h2>
              <div className="flex items-center gap-3 text-xs text-base-content/60">
                {secondsLeft != null && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 tabular-nums ${
                      secondsLeft <= 60
                        ? "bg-warning/15 text-warning"
                        : "bg-base-200"
                    }`}
                  >
                    <Clock className="h-3 w-3" />
                    {formatCountdown(secondsLeft)}
                  </span>
                )}
                {waitingSms && !smsCode && (
                  <span className="inline-flex items-center gap-2">
                    {polling ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                    ) : (
                      <span className="pulse-dot" aria-hidden />
                    )}
                    Waiting…
                  </span>
                )}
              </div>
            </div>

            <div>
              <p className="mb-1 text-sm text-base-content/50">Phone number</p>
              <p className="phone-display text-2xl font-bold text-base-content sm:text-[1.75rem]">
                {phoneDisplay}
              </p>
              <p className="mt-1 text-xs text-base-content/40 tabular-nums">
                {phoneCopyValue(phoneNumber)}
              </p>
            </div>

            <button
              type="button"
              className="btn btn-outline h-11 w-full gap-2 rounded-xl border-base-300 font-medium"
              onClick={() => void handleCopy(phoneNumber, "Number", "phone")}
            >
              {copiedField === "phone" ? (
                <Check className="h-4 w-4 text-success" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              {copiedField === "phone" ? "Copied" : "Copy number"}
            </button>

            {smsCode && (
              <>
                <div className="divider my-1 text-base-content/30">code</div>
                <div>
                  <p className="mb-2 text-sm text-base-content/50">
                    Verification code
                  </p>
                  <p className="code-display text-center text-4xl font-bold text-primary sm:text-5xl">
                    {codeDisplay}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary h-12 w-full gap-2 rounded-xl text-base font-medium"
                  onClick={() => void handleCopy(smsCode, "Code", "code")}
                >
                  {copiedField === "code" ? (
                    <Check className="h-5 w-5" />
                  ) : (
                    <Copy className="h-5 w-5" />
                  )}
                  {copiedField === "code" ? "Copied" : "Copy code"}
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {/* Toasts */}
      <div className="toast toast-top toast-center z-50 w-full max-w-md px-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="alert flex w-full justify-center rounded-xl border border-base-300 bg-base-100 py-3 shadow-lg"
          >
            <Check className="h-4 w-4 shrink-0 text-success" />
            <span className="text-sm font-medium">{t.message}</span>
          </div>
        ))}
      </div>

      <footer className="mt-auto pt-10 text-center text-xs text-base-content/40">
        <p>Secured via server proxy · Keys never exposed</p>
        <p className="mt-2">
          <a
            href="https://docs.pvadeals.com/"
            target="_blank"
            rel="noreferrer"
            className="link link-hover text-base-content/50"
          >
            PvaDeals API docs
          </a>
        </p>
      </footer>
    </ProviderShell>
  );
}
