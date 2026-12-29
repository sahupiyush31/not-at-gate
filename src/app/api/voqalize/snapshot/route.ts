import { NextResponse } from "next/server";
import { buildGateySnapshot } from "@/lib/voqalize/snapshot";
import { checkRateLimit } from "@/lib/security/rate-limit";

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function GET(request: Request) {
  const snapshot = await buildGateySnapshot();
  const rateKey = snapshot.user_id
    ? `voqalize-snapshot:user:${snapshot.user_id}`
    : `voqalize-snapshot:ip:${getClientIp(request)}`;
  const rl = checkRateLimit(rateKey, snapshot.user_id ? 30 : 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many refresh requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  return NextResponse.json(snapshot, {
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
