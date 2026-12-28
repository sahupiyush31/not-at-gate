import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/security/rate-limit";

const languageSchema = z.object({
  language: z.enum(["en-IN", "kn-IN"]),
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

  const rl = checkRateLimit(`voqalize-lang:${user.id}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many language updates. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = languageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Language must be en-IN or kn-IN" },
      { status: 400 }
    );
  }

  const serviceClient = createServiceRoleClient();
  const { error } = await serviceClient
    .from("profiles")
    .update({ preferred_language: parsed.data.language })
    .eq("id", user.id);

  if (error) {
    console.error("[voqalize/language] update error", {
      message: error.message,
    });
    return NextResponse.json(
      { error: "Failed to save language preference" },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, language: parsed.data.language });
}
