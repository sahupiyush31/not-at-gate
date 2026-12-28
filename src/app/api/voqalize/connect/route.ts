import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAccountApprovedAndCurrent } from "@/lib/auth/require-role";
import { checkRateLimit } from "@/lib/security/rate-limit";
import type { Profile } from "@/types/database";

const VOQALIZE_SIGNAL_URL = "https://signal.voqalize.com/api/v1/sessions.connect";

export async function POST() {
  const secretKey = process.env.VOQALIZE_SECRET_KEY;
  const agentId = process.env.VOQALIZE_AGENT_ID;

  if (!secretKey || !agentId) {
    return NextResponse.json(
      { error: "Gatey voice service is not configured on this server." },
      { status: 503 }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: "Please sign in first to talk to Gatey." },
      { status: 401 }
    );
  }

  const rl = checkRateLimit(`voqalize-connect:${user.id}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many voice session requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single<Profile>();

  // Only pass opaque identifiers derived strictly from the server-verified session.
  // Never pass email, phone, name, PINs, or client-supplied user IDs.
  const isApproved = profile ? isAccountApprovedAndCurrent(profile) : false;
  const effectiveRole =
    profile && isApproved ? profile.role : "pending_staff";
  const preferredLanguage =
    profile?.preferred_language === "kn-IN" ? "kn-IN" : "en-IN";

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
          user_id: user.id,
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
