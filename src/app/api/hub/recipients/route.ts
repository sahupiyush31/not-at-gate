import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { isAccountApprovedAndCurrent } from "@/lib/auth/require-role";
import { checkRateLimit } from "@/lib/security/rate-limit";
import type { Profile } from "@/types/database";

export async function GET(request: Request) {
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
    (profile.role !== "caretaker" && profile.role !== "super_admin") ||
    !isAccountApprovedAndCurrent(profile)
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rl = checkRateLimit(`hub-recipients:${user.id}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many search requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) {
    return NextResponse.json({ recipients: [] });
  }

  // Strip commas/wildcards that could break PostgREST OR filter syntax.
  const safeQ = q.replace(/[,()%*]/g, "");
  if (!safeQ) {
    return NextResponse.json({ recipients: [] });
  }

  const pattern = `%${safeQ}%`;
  const serviceClient = createServiceRoleClient();
  const { data, error } = await serviceClient
    .from("profiles")
    .select(
      "id, email, display_name, phone_number, roll_number, default_hostel_id, default_room_label"
    )
    .eq("role", "student")
    .or(
      `email.ilike.${pattern},display_name.ilike.${pattern},phone_number.ilike.${pattern},roll_number.ilike.${pattern},default_room_label.ilike.${pattern}`
    )
    .limit(8);

  if (error) {
    console.error("[hub/recipients] search error", { message: error.message });
    return NextResponse.json(
      { error: "Recipient search failed." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { recipients: data ?? [] },
    { headers: { "Cache-Control": "no-store" } }
  );
}
