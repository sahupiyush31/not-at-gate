import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isAccountApprovedAndCurrent } from "@/lib/auth/require-role";
import { checkRateLimit } from "@/lib/security/rate-limit";
import type { Profile } from "@/types/database";

const verifySchema = z.object({
  parcelId: z.string().uuid("Invalid parcel ID"),
  pin: z.string().regex(/^\d{4}$/, "PIN must be exactly 4 digits"),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single<Profile>();

  if (
    !profile ||
    profile.role !== "caretaker" ||
    !isAccountApprovedAndCurrent(profile)
  ) {
    return NextResponse.json(
      { error: "Only approved caretakers can verify desk pickup PINs." },
      { status: 403 }
    );
  }

  const rl = checkRateLimit(`desk-pickup:${user.id}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many verification attempts. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 }
    );
  }

  const { data: verified, error } = await supabase.rpc(
    "verify_desk_pickup_pin",
    {
      p_parcel_id: parsed.data.parcelId,
      p_pin: parsed.data.pin,
    }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  if (!verified) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Incorrect or temporarily locked PIN. 5 failed attempts trigger a 15-minute lock.",
      },
      { status: 401 }
    );
  }

  return NextResponse.json({ ok: true, status: "delivered" });
}
