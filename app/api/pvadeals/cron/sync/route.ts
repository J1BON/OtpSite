import { NextRequest, NextResponse } from "next/server";
import { syncServicesCatalogFromApi } from "@/lib/pvadeals/sync-services-catalog";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

function isCronAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;

  const auth = request.headers.get("authorization");
  if (auth === `Bearer ${secret}`) return true;

  const querySecret = request.nextUrl.searchParams.get("secret");
  return querySecret === secret;
}

export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const result = await syncServicesCatalogFromApi();

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error ?? "Sync failed",
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      ok: true,
      message: `PvaDeals catalog sync finished (${result.count} services)`,
      count: result.count,
    });
  } catch (err) {
    console.error("[api/cron/sync]", err);
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Sync failed",
      },
      { status: 500 },
    );
  }
}
