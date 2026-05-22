import { NextRequest, NextResponse } from "next/server";
import {
  fetchPvaDeals,
  PvaDealsApiError,
  type PvaDealsPurchaseRequest,
} from "@/lib/pvadeals/pvadeals-api";
import { clearLiveSms } from "@/lib/pvadeals/sms-live-cache";
import { clearSmsInbox } from "@/lib/pvadeals/sms-inbox";

export async function GET(request: NextRequest) {
  const serviceId = request.nextUrl.searchParams.get("pid");
  const areaCode =
    request.nextUrl.searchParams.get("areaCode") ??
    request.nextUrl.searchParams.get("secret_key");

  if (!serviceId) {
    return NextResponse.json({ error: "pid is required" }, { status: 400 });
  }

  try {
    const payload: {
      services: Array<{ serviceId: string; areaCode?: string }>;
    } = {
      services: [{ serviceId }],
    };

    const area = areaCode?.trim();
    if (area && /^\d{3}$/.test(area)) {
      payload.services[0].areaCode = area;
    }

    const data = await fetchPvaDeals<{
      requests?: PvaDealsPurchaseRequest[];
    }>("/v3/api/purchase", {
      method: "POST",
      body: payload,
    });

    const req = data?.requests?.[0];
    if (req?._id) {
      await clearSmsInbox(req._id);
      clearLiveSms(req._id);
    }
    if (!req?.number || !req._id) {
      return NextResponse.json(
        { error: "Invalid purchase response from PvaDeals" },
        { status: 502 },
      );
    }

    const endMs = req.endTime ? Date.parse(req.endTime) : NaN;

    return NextResponse.json({
      phoneNumber: req.number,
      apiPn: req.number,
      requestId: req._id,
      endTime: req.endTime,
      expiresAt: Number.isFinite(endMs) ? endMs : undefined,
      allowFlag: req.allowFlag,
      allowReuse: req.allowReuse === true,
      raw: req,
    });
  } catch (err) {
    if (err instanceof PvaDealsApiError) {
      return NextResponse.json(
        { error: err.message, code: err.apiStatus },
        { status: err.httpStatus },
      );
    }

    console.error("[api/getNumber]", err);
    return NextResponse.json(
      { error: "Failed to get phone number" },
      { status: 500 },
    );
  }
}
