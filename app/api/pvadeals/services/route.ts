import { NextRequest, NextResponse } from "next/server";
import { getServices } from "@/lib/pvadeals/discover-services";
import { PvaDealsApiError } from "@/lib/pvadeals/pvadeals-api";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const forceRefresh =
    request.nextUrl.searchParams.get("refresh") === "1" ||
    request.nextUrl.searchParams.get("refresh") === "true";

  try {
    const { services, cached, updatedAt, source, refreshing, setupHint } =
      await getServices({
        forceRefresh,
      });

    return NextResponse.json({
      services,
      count: services.length,
      cached,
      updatedAt,
      source,
      refreshing: refreshing ?? false,
      setupHint: services.length === 0 ? setupHint : undefined,
    });
  } catch (err) {
    if (err instanceof PvaDealsApiError) {
      return NextResponse.json(
        { error: err.message, code: err.apiStatus },
        { status: err.httpStatus },
      );
    }

    console.error("[api/services]", err);
    return NextResponse.json(
      { error: "Failed to load services from PvaDeals" },
      { status: 500 },
    );
  }
}
