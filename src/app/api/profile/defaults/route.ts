import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/security/rate-limit";

const defaultsSchema = z.object({
  defaultHostelId: z.string().uuid().nullable().optional(),
  defaultRoomLabel: z.string().trim().max(40).nullable().optional(),
  phoneNumber: z
    .string()
    .trim()
    .max(20)
    .regex(/^[+\d\s-]*$/, "Enter a valid phone number")
    .nullable()
    .optional(),
  rollNumber: z.string().trim().max(40).nullable().optional(),
});

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data } = await supabase
    .from("profiles")
    .select(
      "default_hostel_id, default_room_label, phone_number, roll_number"
    )
    .eq("id", user.id)
    .single();

  return NextResponse.json(data ?? {}, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = checkRateLimit(`profile-defaults:${user.id}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many profile updates. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = defaultsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid profile defaults" },
      { status: 400 }
    );
  }

  const updates = {
    default_hostel_id: parsed.data.defaultHostelId ?? null,
    default_room_label: parsed.data.defaultRoomLabel
      ? parsed.data.defaultRoomLabel.trim().toUpperCase()
      : null,
    phone_number: parsed.data.phoneNumber
      ? parsed.data.phoneNumber.trim()
      : null,
    roll_number: parsed.data.rollNumber
      ? parsed.data.rollNumber.trim().toUpperCase()
      : null,
  };

  const serviceClient = createServiceRoleClient();
  const { error } = await serviceClient
    .from("profiles")
    .update(updates)
    .eq("id", user.id);

  if (error) {
    console.error("[profile/defaults] update error", { message: error.message });
    return NextResponse.json(
      { error: "Could not save profile defaults." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, ...updates });
}
