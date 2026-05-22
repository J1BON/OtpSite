import { NextRequest, NextResponse } from "next/server";
import { fetchPvaDeals, PvaDealsApiError } from "@/lib/pvadeals/pvadeals-api";

export async function POST(request: NextRequest) {
  let body: { requestId?: string; rid?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const requestId = body.requestId?.trim() || body.rid?.trim();
  if (!requestId) {
    return NextResponse.json(
      { error: "requestId is required" },
      { status: 400 },
    );
  }

  try {
    await fetchPvaDeals<boolean>(
      `/v3/api/flag/${encodeURIComponent(requestId)}`,
      { method: "POST" },
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof PvaDealsApiError) {
      return NextResponse.json(
        { error: err.message, code: err.apiStatus },
        { status: err.httpStatus },
      );
    }

    console.error("[api/release]", err);
    return NextResponse.json(
      { error: "Failed to release number" },
      { status: 500 },
    );
  }
}
