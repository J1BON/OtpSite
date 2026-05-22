import { NextRequest, NextResponse } from "next/server";
import {
  fetchPvaDeals,
  PvaDealsApiError,
  type PvaDealsPurchaseRequest,
} from "@/lib/pvadeals/pvadeals-api";
import { clearLiveSms } from "@/lib/pvadeals/sms-live-cache";
import { clearSmsInbox } from "@/lib/pvadeals/sms-inbox";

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
    await clearSmsInbox(requestId);
    clearLiveSms(requestId);

    const data = await fetchPvaDeals<PvaDealsPurchaseRequest>(
      `/v3/api/reuse/${encodeURIComponent(requestId)}`,
      { method: "POST" },
    );

    const endMs = data.endTime ? Date.parse(data.endTime) : NaN;

    return NextResponse.json({
      ok: true,
      requestId: data._id ?? requestId,
      number: data.number,
      allowReuse: data.allowReuse,
      allowFlag: data.allowFlag,
      expiresAt: Number.isFinite(endMs) ? endMs : undefined,
    });
  } catch (err) {
    if (err instanceof PvaDealsApiError) {
      return NextResponse.json(
        { error: err.message, code: err.apiStatus },
        { status: err.httpStatus },
      );
    }

    console.error("[api/reuse]", err);
    return NextResponse.json(
      { error: "Failed to reactivate number" },
      { status: 500 },
    );
  }
}
