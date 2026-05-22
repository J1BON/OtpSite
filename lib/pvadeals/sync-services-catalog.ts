import { fetchPvaDeals, type PvaDealsService } from "@/lib/pvadeals/pvadeals-api";
import { writeCache } from "@/lib/pvadeals/discover-services";
import type { Service } from "@/lib/pvadeals/types";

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

export async function syncServicesCatalogFromApi(): Promise<{
  ok: boolean;
  count: number;
  error?: string;
}> {
  try {
    const data = await fetchPvaDeals<{ services?: PvaDealsService[] }>(
      "/v3/api/services/all",
    );
    const rows = Array.isArray(data?.services) ? data.services : [];
    const services = rows
      .map(mapService)
      .filter((s) => s.pid && s.name)
      .sort((a, b) => a.name.localeCompare(b.name));

    if (services.length === 0) {
      return { ok: false, count: 0, error: "No services returned from PvaDeals" };
    }

    await writeCache(services);
    return { ok: true, count: services.length };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to sync services";
    return { ok: false, count: 0, error: message };
  }
}
