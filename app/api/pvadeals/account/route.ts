import { NextResponse } from "next/server";
import { fetchPvaDeals, PvaDealsApiError } from "@/lib/pvadeals/pvadeals-api";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await fetchPvaDeals<{ credits?: number }>("/v3/api/balance");
    const raw =
      typeof data?.credits === "number" && Number.isFinite(data.credits)
        ? data.credits
        : null;
    const balance = raw !== null ? Math.round(raw * 100) / 100 : null;

    if (balance === null) {
      return NextResponse.json(
        { error: "Balance not found in PvaDeals response" },
        { status: 502 },
      );
    }

    return NextResponse.json({
      balance,
      source: "pvadeals",
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    if (err instanceof PvaDealsApiError) {
      return NextResponse.json(
        { error: err.message, code: err.apiStatus },
        { status: err.httpStatus },
      );
    }

    console.error("[api/account]", err);
    return NextResponse.json(
      { error: "Failed to load account balance" },
      { status: 500 },
    );
  }
}
