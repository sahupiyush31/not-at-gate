import { NextResponse } from "next/server";
import { buildGateySnapshot } from "@/lib/voqalize/snapshot";
import { checkRateLimit } from "@/lib/security/rate-limit";

const VOQALIZE_SIGNAL_URL = "https://signal.voqalize.com/api/v1/sessions.connect";

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(request: Request) {
  const secretKey = process.env.VOQALIZE_SECRET_KEY;
  const agentId = process.env.VOQALIZE_AGENT_ID;

  if (!secretKey || !agentId) {
    return NextResponse.json(
      { error: "Gatey voice service is not configured on this server." },
      { status: 503 }
    );
  }

  // Prefetch role-scoped live snapshot on the server (never contains PINs or secrets).
  const snapshot = await buildGateySnapshot();

  // Strict rate limit: per-user when signed in, per-IP for landing page guests.
  const rateKey = snapshot.user_id
    ? `voqalize-connect:user:${snapshot.user_id}`
    : `voqalize-connect:ip:${getClientIp(request)}`;
  const rateMax = snapshot.user_id ? 10 : 5;
  const rl = checkRateLimit(rateKey, rateMax, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many voice session requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  try {
    const res = await fetch(VOQALIZE_SIGNAL_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        agent_id: agentId,
        init: {
          user_id: snapshot.user_id,
          role: snapshot.role,
          approved: snapshot.approved,
          preferred_language: snapshot.preferred_language,
          snapshot,
        },
        config: {
          record: false,
          stt: {
            model: "audira-multi",
            languages:
              snapshot.preferred_language === "kn-IN"
                ? ["kn", "en"]
                : ["en", "kn"],
          },
          tts: {
            voice: "aurivox-1/priya",
            language: snapshot.preferred_language,
          },
        },
      }),
      cache: "no-store",
    });

    const text = await res.text();
    return new NextResponse(text, {
      status: res.status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch (err) {
    console.error("[voqalize/connect] upstream error", {
      message: err instanceof Error ? err.message : "Unknown error",
    });
    return NextResponse.json(
      { error: "Unable to connect to Gatey right now. Please try again." },
      { status: 502 }
    );
  }
}
