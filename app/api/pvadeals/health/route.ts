import { NextResponse } from "next/server";

/** Public liveness check for Render / uptime monitors (no login required). */
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    app: "otp-j1bon",
    provider: "pvadeals",
  });
}
