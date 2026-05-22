import { NextRequest, NextResponse } from "next/server";
import {
  fetchPvaDeals,
  PvaDealsApiError,
  type PvaDealsService,
} from "@/lib/pvadeals/pvadeals-api";
import { readCache, writeCache } from "@/lib/pvadeals/discover-services";
import type { Service } from "@/lib/pvadeals/types";

export const dynamic = "force-dynamic";

function stockFromRow(row: PvaDealsService | undefined): number {
  if (typeof row?.STRstock === "number" && Number.isFinite(row.STRstock)) {
    return Math.max(0, Math.floor(row.STRstock));
  }
  return 0;
}

async function resolveStrStock(
  serviceId: string,
  forceRefresh: boolean,
): Promise<{ stock: number; source: string }> {
  const cache = await readCache();
  const cached = cache?.services?.find((s) => s.pid === serviceId);

  if (!forceRefresh && cached && typeof cached.strStock === "number") {
    return { stock: Math.max(0, cached.strStock), source: "cache" };
  }

  const data = await fetchPvaDeals<{ services?: PvaDealsService[] }>(
    "/v3/api/services/all",
  );
  const rows = Array.isArray(data?.services) ? data.services : [];
  const row = rows.find((s) => s._id === serviceId);
  const stock = stockFromRow(row);

  if (cache?.services?.length && row) {
    const next: Service[] = cache.services.map((s) =>
      s.pid === serviceId
        ? {
            ...s,
            strStock: stock,
            cost:
              typeof row.STRprice === "number" ? row.STRprice : s.cost,
          }
        : s,
    );
    await writeCache(next);
  }

  return { stock, source: "api" };
}

export async function GET(request: NextRequest) {
  const pid = request.nextUrl.searchParams.get("pid");
  const forceRefresh =
    request.nextUrl.searchParams.get("refresh") === "1" ||
    request.nextUrl.searchParams.get("refresh") === "true";

  if (!pid) {
    return NextResponse.json(
      { error: "pid (service ID) is required" },
      { status: 400 },
    );
  }

  try {
    const { stock, source } = await resolveStrStock(pid, forceRefresh);

    return NextResponse.json({
      countries: [{ code: "us", stock, label: "USA" }],
      source: `pvadeals-${source}`,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    if (err instanceof PvaDealsApiError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.apiStatus,
          countries: [] as unknown[],
        },
        { status: err.httpStatus },
      );
    }

    console.error("[api/countries]", err);
    return NextResponse.json(
      { error: "Failed to fetch stock" },
      { status: 500 },
    );
  }
}
