"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { BrandMark } from "@/components/layout/BrandMark";
import { SiteFooter } from "@/components/layout/SiteFooter";
import type { UserRole } from "@/types/database";

const ROLE_LABELS: Record<UserRole, string> = {
  student: "Resident",
  pending_staff: "Pending Approval",
  delivery_runner: "Delivery Runner",
  caretaker: "Warehouse Caretaker",
  super_admin: "Super Admin",
};

interface AppShellProps {
  email: string;
  role: UserRole;
  realtimeConnected?: boolean;
  children: React.ReactNode;
}

export function AppShell({
  email,
  role,
  realtimeConnected,
  children,
}: AppShellProps) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col text-[#3b2114]">
      <header className="liquid-glass sticky top-0 z-40 rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <BrandMark />

          <div className="flex items-center gap-3 sm:gap-4">
            {typeof realtimeConnected === "boolean" ? (
              <span
                className="liquid-glass-subtle inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs text-[#6b4430]"
                title={realtimeConnected ? "Live updates active" : "Reconnecting"}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${
                    realtimeConnected ? "bg-[#7a3e22]" : "bg-[#d2bcae]"
                  }`}
                />
                <span className="hidden sm:inline">
                  {realtimeConnected ? "Live" : "Reconnecting"}
                </span>
              </span>
            ) : null}

            <div className="hidden text-right sm:block">
              <p className="max-w-[200px] truncate text-xs font-medium text-[#3b2114]">
                {email}
              </p>
              <p className="text-[11px] font-semibold text-[#7a3e22]">
                {ROLE_LABELS[role]}
              </p>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="liquid-glass-subtle min-h-[38px] rounded-full px-3.5 py-1.5 text-xs font-medium text-[#7a3e22] transition hover:bg-white/80 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
            >
              {signingOut ? "Signing out..." : "Sign out"}
            </button>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-[#ebd9cb]/70 px-4 py-1.5 text-[11px] sm:hidden">
          <span className="min-w-0 truncate text-[#6b4430]">{email}</span>
          <span className="shrink-0 font-semibold text-[#7a3e22]">
            {ROLE_LABELS[role]}
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
        {children}
      </main>

      <SiteFooter />
    </div>
  );
}
