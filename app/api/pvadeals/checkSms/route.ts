import { NextRequest, NextResponse } from "next/server";
import {
  extractVerificationCode,
  isSmsCompleted,
  isSmsStillWaiting,
  isTerminalFailure,
  PvaDealsApiError,
} from "@/lib/pvadeals/pvadeals-api";
import { pollPvaDealsSms } from "@/lib/pvadeals/poll-pvadeals-sms";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const requestId =
    request.nextUrl.searchParams.get("requestId") ??
    request.nextUrl.searchParams.get("rid");

  if (!requestId) {
    return NextResponse.json(
      { error: "requestId is required" },
      { status: 400 },
    );
  }

  try {
    const result = await pollPvaDealsSms(requestId);

    if (result.code) {
      return NextResponse.json(
        {
          code: result.code,
          pending: false,
          source: result.source,
          allowReuse: result.allowReuse,
          allowFlag: result.allowFlag,
          status: result.status,
          messageCounter: result.messageCounter,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const status = result.status;

    if (isTerminalFailure(status)) {
      return NextResponse.json(
        {
          error:
            status.toUpperCase() === "TIMEOUT"
              ? "Number expired without receiving SMS"
              : "Number was flagged or cancelled",
          status,
          allowReuse: result.allowReuse,
          allowFlag: result.allowFlag,
          messageCounter: result.messageCounter,
        },
        { status: 400 },
      );
    }

    if (isSmsCompleted(status)) {
      const fromRaw = result.rawMessage
        ? extractVerificationCode(result.rawMessage)
        : "";
      if (fromRaw) {
        return NextResponse.json(
          {
            code: fromRaw,
            pending: false,
            source: result.source,
            allowReuse: result.allowReuse,
            allowFlag: result.allowFlag,
            status,
            messageCounter: result.messageCounter,
          },
          { headers: { "Cache-Control": "no-store" } },
        );
      }
      return NextResponse.json(
        {
          error:
            "PvaDeals marked this number COMPLETED but the code could not be read. Check the SMS in your PvaDeals dashboard.",
          status,
          pending: false,
          rawMessage: result.rawMessage,
          allowReuse: result.allowReuse,
          allowFlag: result.allowFlag,
          messageCounter: result.messageCounter,
        },
        { status: 422 },
      );
    }

    const turbo = result.messageCounter > 0;
    const waiting = isSmsStillWaiting(status) || turbo;

    return NextResponse.json(
      {
        pending: waiting,
        message: turbo
          ? "SMS detected — fetching code…"
          : "SMS not received yet",
        turbo,
        allowReuse: result.allowReuse || turbo,
        allowFlag: result.allowFlag,
        status,
        messageCounter: result.messageCounter,
        rawMessage: result.rawMessage,
      },
      {
        status: 202,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    if (err instanceof PvaDealsApiError) {
      const transient =
        err.httpStatus === 202 ||
        err.httpStatus === 429 ||
        err.httpStatus === 502 ||
        err.httpStatus === 504;
      if (transient) {
        return NextResponse.json(
          {
            pending: true,
            message: err.message,
            turbo: false,
          },
          { status: 202, headers: { "Cache-Control": "no-store" } },
        );
      }
      return NextResponse.json(
        { error: err.message, code: err.apiStatus },
        { status: err.httpStatus },
      );
    }

    console.error("[api/pvadeals/checkSms]", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to check SMS",
        pending: true,
      },
      { status: 202 },
    );
  }
}
