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

  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"email" | "verify">("email");
  const [loading, setLoading] = useState(false);

  const normalizedEmail = email.trim().toLowerCase();

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!normalizedEmail) return;

    setLoading(true);
    try {
      const supabase = createClient();
      const siteUrl =
        process.env.NEXT_PUBLIC_SITE_URL ?? window.location.origin;

      const { error } = await supabase.auth.signInWithOtp({
        email: normalizedEmail,
        options: {
          emailRedirectTo: `${siteUrl}/auth/callback`,
          shouldCreateUser: true,
        },
      });

      if (error) {
        toast({
          variant: "error",
          title: "Could not send sign-in email",
          description: error.message,
        });
        return;
      }

      setStep("verify");
      toast({
        variant: "success",
        title: "Check your inbox",
        description:
          "We sent a sign-in link and 6-digit verification code to your email.",
      });
    } catch (err) {
      toast({
        variant: "error",
        title: "Sign-in error",
        description:
          err instanceof Error ? err.message : "Unable to send sign-in email",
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
        description: "Enter the 6-digit code from your email.",
      });
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.verifyOtp({
        email: normalizedEmail,
        token: cleanedOtp,
        type: "email",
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
            Passwordless Sign In
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#3b2114]">
            Sign in to Not At Gate
          </h1>
          <p className="mt-1.5 text-sm text-[#6b4430]">
            No password needed—we&apos;ll email you a quick sign-in link and
            6-digit code.
          </p>

          {step === "email" ? (
            <form
              onSubmit={handleSendOtp}
              className="mt-6 space-y-4 border-t border-[#ebd9cb]/80 pt-6"
            >
              <div>
                <label
                  htmlFor="email"
                  className="block text-xs font-semibold text-[#3b2114]"
                >
                  Email address
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="liquid-glass-input mt-2 w-full rounded-xl px-3.5 py-3 text-sm text-[#3b2114] placeholder:text-[#834b30]/70 focus:border-[#7a3e22] focus:outline-none focus:ring-2 focus:ring-[#7a3e22]/25"
                />
              </div>

              <button
                type="submit"
                disabled={loading || !normalizedEmail}
                className="flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#7a3e22] px-4 py-3 text-sm font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
              >
                {loading ? "Sending code..." : "Continue with Email"}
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
                Sent to{" "}
                <strong className="text-[#3b2114]">{normalizedEmail}</strong>.
                Click the link in your email or enter the 6-digit code below.
              </p>

              <div>
                <label
                  htmlFor="otp"
                  className="block text-xs font-semibold text-[#3b2114]"
                >
                  6-digit code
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
                {loading ? "Verifying..." : "Verify & Sign In"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setStep("email");
                  setOtp("");
                }}
                className="liquid-glass-subtle min-h-[40px] w-full rounded-full px-4 py-2.5 text-xs font-medium text-[#7a3e22] transition hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
              >
                Use a different email
              </button>
            </form>
          )}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
