"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { BrandMark } from "@/components/layout/BrandMark";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { useToast } from "@/components/ui/ToastProvider";
import type { RequestedRole } from "@/types/database";

type LoginOptionId = RequestedRole | "super_admin";

const ROLE_OPTIONS: Array<{
  id: LoginOptionId;
  title: string;
  subtitle: string;
  docsNote: string;
}> = [
  {
    id: "student",
    title: "Login as a Student",
    subtitle: "Receive parcels at your hostel or PG room.",
    docsNote:
      "Registration requires Student ID Card (mandatory), plus optional Fee Receipt & Aadhaar Card (JPEG/PDF) + Super Admin approval.",
  },
  {
    id: "delivery_runner",
    title: "Login as a Delivery Runner",
    subtitle: "Deliver assigned parcels and verify handoff PINs.",
    docsNote:
      "Must be 18+. Registration requires PAN Card and Aadhaar Card (JPEG/PDF) + Super Admin approval.",
  },
  {
    id: "caretaker",
    title: "Login as a Warehouse Caretaker",
    subtitle: "Log incoming parcels and dispatch to runners.",
    docsNote:
      "Must be 18+. Registration requires PAN Card and Aadhaar Card (JPEG/PDF) + Super Admin approval.",
  },
  {
    id: "super_admin",
    title: "Login as a Super Admin",
    subtitle: "Review KYC documents, approve roles, and manage hostel hubs.",
    docsNote:
      "Restricted to authorized Super Admin email accounts. Non-admin accounts cannot access the admin console.",
  },
];

function LoginContent() {
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const confirmed = searchParams.get("confirmed") === "true";
  const authError = searchParams.get("error");

  const [selectedRole, setSelectedRole] = useState<LoginOptionId | null>(null);
  const [loadingProvider, setLoadingProvider] = useState<string | null>(null);

  const activeRoleOption = ROLE_OPTIONS.find((r) => r.id === selectedRole);

  async function handleOAuth(provider: "google" | "azure") {
    if (!selectedRole) return;
    setLoadingProvider(provider);
    try {
      const supabase = createClient();
      const siteUrl = window.location.origin;

      if (selectedRole !== "super_admin") {
        document.cookie = `nag_requested_role=${selectedRole}; path=/; max-age=1800; SameSite=Lax`;
      } else {
        document.cookie =
          "nag_requested_role=; path=/; max-age=0; SameSite=Lax";
      }

      const roleQuery =
        selectedRole !== "super_admin" ? `?role=${selectedRole}` : "";

      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${siteUrl}/auth/callback${roleQuery}`,
          scopes: provider === "azure" ? "email" : undefined,
        },
      });

      if (error) {
        toast({
          variant: "error",
          title:
            provider === "google"
              ? "Google sign-in failed"
              : "Outlook sign-in failed",
          description: error.message,
        });
      }
    } catch (err) {
      toast({
        variant: "error",
        title: "Sign-in error",
        description:
          err instanceof Error ? err.message : "Unable to start sign-in",
      });
    } finally {
      setLoadingProvider(null);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-10 sm:py-14">
      <div className="liquid-glass rounded-3xl p-6 sm:p-8">
        {confirmed ? (
          <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-[#7a3e22]/30 bg-[#f7f2ea] px-4 py-3 text-sm font-medium text-[#3b2114]">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-[#7a3e22]"
              aria-hidden="true"
            />
            <span>Email confirmed. You can login now</span>
          </div>
        ) : null}

        {authError ? (
          <div className="mb-5 rounded-xl border border-[#b42318]/40 bg-[#fef3f2] px-4 py-3 text-xs text-[#b42318]">
            Sign-in could not be completed. Please choose your role and try
            again.
          </div>
        ) : null}

        <p className="text-xs font-semibold uppercase tracking-widest text-[#7a3e22]">
          {selectedRole ? "Step 2 of 2" : "Step 1 of 2"}
        </p>
        <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#3b2114]">
          {selectedRole ? activeRoleOption?.title : "Sign in to Not At Gate"}
        </h1>
        <p className="mt-1.5 text-sm text-[#6b4430]">
          {selectedRole
            ? "Continue with your Google or Outlook email account."
            : "Select your account type to continue."}
        </p>

        {!selectedRole ? (
          <div className="mt-6 space-y-3 border-t border-[#ebd9cb]/80 pt-5">
            {ROLE_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setSelectedRole(option.id)}
                className="liquid-glass-subtle block w-full rounded-2xl p-4 text-left transition hover:border-[#7a3e22]/50 hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
              >
                <span className="block text-sm font-bold text-[#3b2114]">
                  {option.title}
                </span>
                <span className="mt-0.5 block text-xs text-[#6b4430]">
                  {option.subtitle}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="mt-6 space-y-3 border-t border-[#ebd9cb]/80 pt-5">
            <p className="rounded-xl border border-[#ebd9cb] bg-[#f7f2ea]/80 px-3.5 py-2.5 text-xs leading-relaxed text-[#5c3a28]">
              {activeRoleOption?.docsNote}
            </p>

            {/* Google OAuth */}
            <button
              type="button"
              disabled={loadingProvider !== null}
              onClick={() => handleOAuth("google")}
              className="flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-full bg-[#7a3e22] px-4 py-3 text-sm font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
            >
              <span>
                {loadingProvider === "google"
                  ? "Connecting to Google..."
                  : "Continue with Google"}
              </span>
            </button>

            {/* Outlook / Microsoft OAuth */}
            <button
              type="button"
              disabled={loadingProvider !== null}
              onClick={() => handleOAuth("azure")}
              className="liquid-glass-subtle flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-full px-4 py-3 text-sm font-semibold text-[#3b2114] transition hover:bg-white/85 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
            >
              <span>
                {loadingProvider === "azure"
                  ? "Connecting to Outlook..."
                  : "Continue with Outlook"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedRole(null)}
              className="w-full pt-2 text-center text-xs font-medium text-[#7a3e22] underline underline-offset-2 hover:text-[#5c2d17]"
            >
              Choose a different role
            </button>
          </div>
        )}

        <p className="mt-6 text-center text-[11px] leading-relaxed text-[#6b4430]">
          By continuing, you consent to verification and delivery processing
          under our{" "}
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
      </div>
    </main>
  );
}

export default function LoginPage() {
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

      <Suspense
        fallback={
          <main className="mx-auto flex w-full max-w-lg flex-1 items-center justify-center px-4 py-12 text-sm text-[#6b4430]">
            Loading sign-in options...
          </main>
        }
      >
        <LoginContent />
      </Suspense>

      <SiteFooter />
    </div>
  );
}
