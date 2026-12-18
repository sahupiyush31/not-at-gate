"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { BrandMark } from "@/components/layout/BrandMark";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { useToast } from "@/components/ui/ToastProvider";

export default function LoginPage() {
  const router = useRouter();
  const { toast } = useToast();

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [channel, setChannel] = useState<"email" | "phone">("email");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [otpType, setOtpType] = useState<"email" | "signup" | "sms">("email");
  const [verifiedIdentifier, setVerifiedIdentifier] = useState("");
  const [step, setStep] = useState<"credentials" | "otp">("credentials");
  const [loading, setLoading] = useState(false);

  const normalizedInput = identifier.trim();
  const isEduInEmail =
    channel === "email" &&
    /^[^@]+@([a-z0-9-]+\.)*edu\.in$/i.test(normalizedInput);

  async function handlePasswordStep(e: React.FormEvent) {
    e.preventDefault();
    if (!normalizedInput || password.length < 8) return;

    setLoading(true);
    try {
      const res = await fetch("/api/auth/password-step", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          channel,
          identifier: normalizedInput,
          password,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        identifier?: string;
        otpType?: "email" | "signup" | "sms";
        message?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        toast({
          variant: "error",
          title: mode === "signup" ? "Sign-up failed" : "Sign-in failed",
          description: data.error ?? "Check your credentials and try again.",
        });
        return;
      }

      setVerifiedIdentifier(data.identifier ?? normalizedInput);
      setOtpType(data.otpType ?? (channel === "email" ? "email" : "sms"));
      setStep("otp");
      toast({
        variant: "success",
        title: "OTP sent",
        description:
          data.message ?? "Enter the 6-digit verification code sent to you.",
      });
    } catch (err) {
      toast({
        variant: "error",
        title: "Authentication error",
        description:
          err instanceof Error ? err.message : "Unable to verify credentials",
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    const cleanedOtp = otp.trim();
    if (!/^\d{6}$/.test(cleanedOtp)) {
      toast({
        variant: "error",
        title: "Invalid code",
        description: "Enter the 6-digit code sent to you.",
      });
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const target = verifiedIdentifier || normalizedInput;
      const { error } =
        channel === "phone"
          ? await supabase.auth.verifyOtp({
              phone: target,
              token: cleanedOtp,
              type: "sms",
            })
          : await supabase.auth.verifyOtp({
              email: target,
              token: cleanedOtp,
              type: otpType === "signup" ? "signup" : "email",
            });

      if (error) {
        toast({
          variant: "error",
          title: "Verification failed",
          description: error.message,
        });
        return;
      }

      toast({
        variant: "success",
        title: "Signed in",
        description: "Taking you to your dashboard...",
      });
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      toast({
        variant: "error",
        title: "Verification error",
        description:
          err instanceof Error ? err.message : "Unable to verify OTP",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col text-[#3b2114]">
      <header className="liquid-glass sticky top-0 z-40 rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <BrandMark subtitle="Hostels & PGs" />
          <Link
            href="/"
            className="liquid-glass-subtle rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#7a3e22] transition hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
          >
            Back to home
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
        <div className="liquid-glass rounded-3xl p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#7a3e22]">
            Two-Step Sign In
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#3b2114]">
            {mode === "signin"
              ? "Sign in to Not At Gate"
              : "Create your Not At Gate account"}
          </h1>
          <p className="mt-1.5 text-sm text-[#6b4430]">
            Enter your email or phone number with your password, then verify
            with a 6-digit OTP.
          </p>

          {step === "credentials" ? (
            <form
              onSubmit={handlePasswordStep}
              className="mt-6 space-y-4 border-t border-[#ebd9cb]/80 pt-5"
            >
              {/* Mode Toggle */}
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f7f2ea] p-1">
                <button
                  type="button"
                  onClick={() => setMode("signin")}
                  className={`min-h-[36px] rounded-lg text-xs font-semibold transition ${
                    mode === "signin"
                      ? "bg-[#7a3e22] text-[#fdfbf3]"
                      : "text-[#6b4430] hover:text-[#3b2114]"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setMode("signup")}
                  className={`min-h-[36px] rounded-lg text-xs font-semibold transition ${
                    mode === "signup"
                      ? "bg-[#7a3e22] text-[#fdfbf3]"
                      : "text-[#6b4430] hover:text-[#3b2114]"
                  }`}
                >
                  Create Account
                </button>
              </div>

              {/* Channel Toggle */}
              <div className="flex items-center gap-4 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-[#3b2114]">
                  <input
                    type="radio"
                    name="auth-channel"
                    checked={channel === "email"}
                    onChange={() => {
                      setChannel("email");
                      setIdentifier("");
                    }}
                    className="accent-[#7a3e22]"
                  />
                  <span>Email</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-[#3b2114]">
                  <input
                    type="radio"
                    name="auth-channel"
                    checked={channel === "phone"}
                    onChange={() => {
                      setChannel("phone");
                      setIdentifier("");
                    }}
                    className="accent-[#7a3e22]"
                  />
                  <span>Phone Number</span>
                </label>
              </div>

              <div>
                <label
                  htmlFor="identifier"
                  className="block text-xs font-semibold text-[#3b2114]"
                >
                  {channel === "email" ? "Email address" : "Phone number"}
                </label>
                <input
                  id="identifier"
                  type={channel === "email" ? "email" : "tel"}
                  required
                  autoComplete={channel === "email" ? "email" : "tel"}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={
                    channel === "email" ? "you@college.edu.in" : "+919876543210"
                  }
                  className="liquid-glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#3b2114] placeholder:text-[#834b30]/70 focus:border-[#7a3e22] focus:outline-none focus:ring-2 focus:ring-[#7a3e22]/25"
                />
                {channel === "email" && normalizedInput.includes("@") ? (
                  <p className="mt-1.5 text-[11px] text-[#6b4430]">
                    {isEduInEmail
                      ? ".edu.in student email detected — instant student access."
                      : "Non-.edu.in emails start as staff pending admin approval."}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="block text-xs font-semibold text-[#3b2114]"
                >
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete={
                    mode === "signin" ? "current-password" : "new-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="liquid-glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#3b2114] placeholder:text-[#834b30]/70 focus:border-[#7a3e22] focus:outline-none focus:ring-2 focus:ring-[#7a3e22]/25"
                />
              </div>

              <button
                type="submit"
                disabled={loading || !normalizedInput || password.length < 8}
                className="flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#7a3e22] px-4 py-3 text-sm font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
              >
                {loading ? "Verifying password..." : "Continue to OTP"}
              </button>

              <p className="text-center text-[11px] leading-relaxed text-[#6b4430]">
                By continuing, you consent to parcel delivery processing under
                our{" "}
                <Link
                  href="/privacy"
                  className="font-medium text-[#7a3e22] underline underline-offset-2 hover:text-[#5c2d17]"
                >
                  Privacy Policy
                </Link>
                ,{" "}
                <Link
                  href="/terms"
                  className="font-medium text-[#7a3e22] underline underline-offset-2 hover:text-[#5c2d17]"
                >
                  Terms
                </Link>
                , and{" "}
                <Link
                  href="/cookies"
                  className="font-medium text-[#7a3e22] underline underline-offset-2 hover:text-[#5c2d17]"
                >
                  Cookie Policy
                </Link>
                .
              </p>
            </form>
          ) : (
            <form
              onSubmit={handleVerifyOtp}
              className="mt-6 space-y-4 border-t border-[#ebd9cb]/80 pt-6"
            >
              <p className="border-l-2 border-[#7a3e22] pl-3 text-xs text-[#5c3a28]">
                Password verified. Enter the 6-digit OTP sent to{" "}
                <strong className="text-[#3b2114]">{verifiedIdentifier}</strong>.
              </p>

              <div>
                <label
                  htmlFor="otp"
                  className="block text-xs font-semibold text-[#3b2114]"
                >
                  6-digit OTP
                </label>
                <input
                  id="otp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={otp}
                  onChange={(e) =>
                    setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  placeholder="123456"
                  className="liquid-glass-input mt-2 w-full rounded-xl px-3.5 py-3 font-mono text-base tracking-[0.35em] text-[#3b2114] placeholder:tracking-normal placeholder:text-[#834b30]/70 focus:border-[#7a3e22] focus:outline-none focus:ring-2 focus:ring-[#7a3e22]/25"
                />
              </div>

              <button
                type="submit"
                disabled={loading || otp.length !== 6}
                className="flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#7a3e22] px-4 py-3 text-sm font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
              >
                {loading ? "Verifying..." : "Verify OTP & Sign In"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setStep("credentials");
                  setOtp("");
                }}
                className="liquid-glass-subtle min-h-[40px] w-full rounded-full px-4 py-2.5 text-xs font-medium text-[#7a3e22] transition hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
              >
                Back to credentials
              </button>
            </form>
          )}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
