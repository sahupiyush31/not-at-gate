import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const credentialsSchema = z.object({
  mode: z.enum(["signin", "signup"]),
  channel: z.enum(["email", "phone"]),
  identifier: z.string().trim().min(3, "Enter your email or phone number"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password is too long"),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = credentialsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid credentials" },
      { status: 400 }
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return NextResponse.json(
      { error: "Auth service is not configured" },
      { status: 500 }
    );
  }

  // Stateless client so no browser session cookie is created until OTP passes.
  const supabase = createSupabaseClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const { mode, channel, identifier, password } = parsed.data;
  const normalized =
    channel === "email"
      ? identifier.toLowerCase()
      : identifier.replace(/[\s()-]/g, "");

  if (channel === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    return NextResponse.json(
      { error: "Enter a valid email address" },
      { status: 400 }
    );
  }

  if (channel === "phone" && !/^\+\d{8,15}$/.test(normalized)) {
    return NextResponse.json(
      { error: "Enter phone in international format (e.g. +919876543210)" },
      { status: 400 }
    );
  }

  if (mode === "signup") {
    const signUpRes =
      channel === "email"
        ? await supabase.auth.signUp({ email: normalized, password })
        : await supabase.auth.signUp({ phone: normalized, password });

    if (signUpRes.error) {
      return NextResponse.json(
        { error: signUpRes.error.message },
        { status: 400 }
      );
    }

    // Ensure a 6-digit OTP is dispatched without setting a browser session.
    const otpRes =
      channel === "email"
        ? await supabase.auth.signInWithOtp({
            email: normalized,
            options: { shouldCreateUser: false },
          })
        : await supabase.auth.signInWithOtp({
            phone: normalized,
            options: { shouldCreateUser: false },
          });

    if (otpRes.error) {
      return NextResponse.json(
        {
          ok: true,
          identifier: normalized,
          otpType: channel === "email" ? "signup" : "sms",
          message: "Account created. Enter the 6-digit verification code sent to you.",
        },
        { status: 200 }
      );
    }

    return NextResponse.json({
      ok: true,
      identifier: normalized,
      otpType: channel === "email" ? "email" : "sms",
      message: "Account created. Enter the 6-digit verification code sent to you.",
    });
  }

  // Sign-in: verify password first on stateless client, then send 6-digit OTP.
  const passwordRes =
    channel === "email"
      ? await supabase.auth.signInWithPassword({ email: normalized, password })
      : await supabase.auth.signInWithPassword({ phone: normalized, password });

  if (passwordRes.error) {
    return NextResponse.json(
      { error: "Invalid credentials. Check your email/phone and password." },
      { status: 401 }
    );
  }

  const otpRes =
    channel === "email"
      ? await supabase.auth.signInWithOtp({
          email: normalized,
          options: { shouldCreateUser: false },
        })
      : await supabase.auth.signInWithOtp({
          phone: normalized,
          options: { shouldCreateUser: false },
        });

  if (otpRes.error) {
    return NextResponse.json(
      { error: otpRes.error.message },
      { status: 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    identifier: normalized,
    otpType: channel === "email" ? "email" : "sms",
    message: "Password verified. Enter the 6-digit OTP sent to you.",
  });
}
