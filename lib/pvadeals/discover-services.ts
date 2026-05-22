import { promises as fs } from "fs";
import path from "path";
import {
  fetchPvaDeals,
  PvaDealsApiError,
  type PvaDealsService,
} from "@/lib/pvadeals/pvadeals-api";
import type { Service } from "@/lib/pvadeals/types";

export type { Service } from "@/lib/pvadeals/types";

type ServiceCache = {
  updatedAt: string;
  services: Service[];
};

const CACHE_PATH = path.join(process.cwd(), ".cache", "pvadeals-services.json");
const LEGACY_CACHE_PATH = path.join(process.cwd(), ".cache", "services.json");

function isPvaCatalog(services: Service[]): boolean {
  const first = services[0];
  return Boolean(first && typeof first.pid === "string");
}

function getCacheTtlMs(): number {
  const hours = Number(process.env.PVADEALS_SERVICE_CACHE_HOURS ?? 12);
  return (Number.isFinite(hours) && hours > 0 ? hours : 12) * 60 * 60 * 1000;
}

export async function readCache(): Promise<ServiceCache | null> {
  try {
    const raw = await fs.readFile(CACHE_PATH, "utf8");
    return JSON.parse(raw) as ServiceCache;
  } catch {
    try {
      const legacy = await fs.readFile(LEGACY_CACHE_PATH, "utf8");
      const parsed = JSON.parse(legacy) as ServiceCache;
      if (parsed?.services?.length && isPvaCatalog(parsed.services)) {
        await writeCache(parsed.services);
        return parsed;
      }
    } catch {
      /* no legacy cache */
    }
    return null;
  }
}

export async function writeCache(services: Service[]): Promise<void> {
  await fs.mkdir(path.dirname(CACHE_PATH), { recursive: true });
  const payload: ServiceCache = {
    updatedAt: new Date().toISOString(),
    services,
  };
  await fs.writeFile(CACHE_PATH, JSON.stringify(payload), "utf8");
}

function isCacheUsable(cache: ServiceCache | null): boolean {
  if (!cache?.updatedAt || !cache.services?.length) return false;
  const age = Date.now() - new Date(cache.updatedAt).getTime();
  return age < getCacheTtlMs();
}

function mapService(row: PvaDealsService): Service {
  return {
    pid: row._id,
    name: row.name?.trim() || row._id,
    cost:
      typeof row.STRprice === "number" && Number.isFinite(row.STRprice)
        ? row.STRprice
        : undefined,
    strStock:
      typeof row.STRstock === "number" && Number.isFinite(row.STRstock)
        ? Math.max(0, Math.floor(row.STRstock))
        : undefined,
  };
}

async function fetchServicesFromApi(): Promise<Service[]> {
  const data = await fetchPvaDeals<{ services?: PvaDealsService[] }>(
    "/v3/api/services/all",
  );
  const rows = Array.isArray(data?.services) ? data.services : [];
  return rows
    .map(mapService)
    .filter((s) => s.pid && s.name)
    .sort((a, b) => a.name.localeCompare(b.name));
}

let backgroundRefresh: Promise<Service[] | null> | null = null;

function refreshInBackground(): void {
  if (backgroundRefresh) return;

  backgroundRefresh = (async () => {
    try {
      const services = await fetchServicesFromApi();
      if (services.length > 0) {
        await writeCache(services);
      }
      return services.length > 0 ? services : null;
    } catch (err) {
      console.error("[getServices] background refresh failed:", err);
      return null;
    } finally {
      backgroundRefresh = null;
    }
  })();
}

export async function getServices(options?: {
  forceRefresh?: boolean;
}): Promise<{
  services: Service[];
  cached: boolean;
  updatedAt?: string;
  source: "api" | "cache";
  refreshing?: boolean;
  setupHint?: string;
}> {
  const forceRefresh = options?.forceRefresh ?? false;
  const cache = await readCache();

  if (isCacheUsable(cache) && !forceRefresh) {
    return {
      services: cache!.services,
      cached: true,
      updatedAt: cache!.updatedAt,
      source: "cache",
    };
  }

  if (cache?.services?.length) {
    if (forceRefresh || !isCacheUsable(cache)) {
      refreshInBackground();
    }
    return {
      services: cache.services,
      cached: true,
      updatedAt: cache.updatedAt,
      source: "cache",
      refreshing: forceRefresh || !isCacheUsable(cache),
    };
  }

  try {
    const services = await fetchServicesFromApi();
    if (services.length > 0) {
      await writeCache(services);
      return {
        services,
        cached: false,
        updatedAt: new Date().toISOString(),
        source: "api",
      };
    }
  } catch (err) {
    console.error("[getServices] api fetch failed:", err);
    if (err instanceof PvaDealsApiError && err.httpStatus === 401) {
      return {
        services: [],
        cached: false,
        source: "cache",
        setupHint:
          "Set PVADEALS_API_KEY in .env.local (from app.pvadeals.com → Settings → API Keys), then restart the dev server.",
      };
    }
  }

  if (cache?.services?.length) {
    refreshInBackground();
    return {
      services: cache.services,
      cached: true,
      updatedAt: cache.updatedAt,
      source: "cache",
      refreshing: true,
    };
  }

  return {
    services: [],
    cached: false,
    source: "cache",
    setupHint:
      "Add PVADEALS_API_KEY to .env.local, restart npm run dev, then use Sync services.",
  };
}
