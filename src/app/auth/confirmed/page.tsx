import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { BrandMark } from "@/components/layout/BrandMark";
import { SiteFooter } from "@/components/layout/SiteFooter";

export const metadata: Metadata = {
  title: "Email Confirmed — Not At Gate",
  description: "Your email address has been confirmed. You can now sign in.",
};

export default function EmailConfirmedPage() {
  return (
    <div className="flex min-h-screen flex-col text-[#3b2114]">
      <header className="liquid-glass sticky top-0 z-40 rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <BrandMark subtitle="Hostels & PGs" />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
        <div className="liquid-glass rounded-3xl p-7 text-center sm:p-9">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#7a3e22]/10 text-[#7a3e22]">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-[#3b2114]">
            Email confirmed. You can login now
          </h1>
          <p className="mt-2 text-sm text-[#6b4430]">
            Your email address is verified. Return to the login page, choose
            your role, and continue to submit your verification documents.
          </p>

          <Link
            href="/login?confirmed=true"
            className="mt-6 inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#7a3e22] px-5 py-2.5 text-sm font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
          >
            Go to Login
          </Link>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
