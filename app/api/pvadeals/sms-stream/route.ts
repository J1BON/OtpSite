import { NextRequest } from "next/server";
import {
  isTerminalFailure,
  PvaDealsApiError,
} from "@/lib/pvadeals/pvadeals-api";
import {
  pollPvaDealsSms,
  SMS_SERVER_POLL_MS,
} from "@/lib/pvadeals/poll-pvadeals-sms";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_POLLS = 180;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function GET(request: NextRequest) {
  const requestId =
    request.nextUrl.searchParams.get("requestId") ??
    request.nextUrl.searchParams.get("rid");

  if (!requestId) {
    return new Response("requestId is required", { status: 400 });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: Record<string, unknown>) => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(payload)}\n\n`),
        );
      };

      send({ type: "connected" });

      let turbo = false;

      for (let i = 0; i < MAX_POLLS; i++) {
        try {
          const result = await pollPvaDealsSms(requestId);

          if (result.code) {
            send({
              type: "code",
              code: result.code,
              source: result.source,
              allowReuse: result.allowReuse,
              status: result.status,
            });
            controller.close();
            return;
          }

          if (isTerminalFailure(result.status)) {
            send({
              type: "error",
              error:
                result.status === "TIMEOUT"
                  ? "Number expired without receiving SMS"
                  : "Number was flagged or cancelled",
              status: result.status,
            });
            controller.close();
            return;
          }

          if (result.messageCounter > 0) {
            turbo = true;
          }

          send({
            type: "pending",
            status: result.status,
            messageCounter: result.messageCounter,
            turbo,
            allowReuse: result.allowReuse,
          });

          const delay = turbo ? 200 : SMS_SERVER_POLL_MS;
          await sleep(delay);
        } catch (err) {
          const transient =
            err instanceof PvaDealsApiError &&
            (err.httpStatus === 202 ||
              err.httpStatus === 429 ||
              err.httpStatus === 502 ||
              err.httpStatus === 504);
          if (transient) {
            send({
              type: "pending",
              status: "RESERVED",
              messageCounter: 0,
              turbo: false,
            });
            await sleep(SMS_SERVER_POLL_MS);
            continue;
          }
          const message =
            err instanceof PvaDealsApiError
              ? err.message
              : "SMS stream failed";
          send({ type: "error", error: message });
          controller.close();
          return;
        }
      }

      send({ type: "timeout", error: "Still waiting for SMS" });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
