import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAccountApprovedAndCurrent } from "@/lib/auth/require-role";
import { checkRateLimit } from "@/lib/security/rate-limit";
import type { Profile } from "@/types/database";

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

  let userId: string | null = null;
  let effectiveRole = "guest";
  let isApproved = false;
  let preferredLanguage: "en-IN" | "kn-IN" = "en-IN";

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      userId = user.id;
      const { data: profile } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single<Profile>();

      isApproved = profile ? isAccountApprovedAndCurrent(profile) : false;
      effectiveRole = profile && isApproved ? profile.role : "pending_staff";
      preferredLanguage =
        profile?.preferred_language === "kn-IN" ? "kn-IN" : "en-IN";
    }
  } catch {
    // Proceed as unauthenticated guest on public landing page.
  }

  // Strict rate limit: per-user when signed in, per-IP for landing page guests.
  const rateKey = userId
    ? `voqalize-connect:user:${userId}`
    : `voqalize-connect:ip:${getClientIp(request)}`;
  const rateMax = userId ? 10 : 5;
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
          user_id: userId,
          role: effectiveRole,
          approved: isApproved,
          preferred_language: preferredLanguage,
        },
        config: {
          record: false,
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
