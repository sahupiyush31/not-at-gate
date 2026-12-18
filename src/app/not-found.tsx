import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark } from "@/components/layout/BrandMark";
import { SiteFooter } from "@/components/layout/SiteFooter";

export const metadata: Metadata = {
  title: "Page Not Found — Not At Gate",
  description: "The requested Not At Gate page could not be found.",
};

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col text-[#3b2114]">
      <header className="liquid-glass sticky top-0 z-40 rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <BrandMark subtitle="Hostels & PGs" />
          <Link
            href="/login"
            className="liquid-glass-subtle rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#7a3e22] transition hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
          >
            Sign in
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 py-16 sm:px-6">
        <div className="liquid-glass rounded-3xl p-7 sm:p-10">
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-[#7a3e22]">
            404
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#3b2114] sm:text-4xl">
            This page isn&apos;t here.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#6b4430]">
            The link may be mistyped or the page may have moved. Head back home
            or sign in to view your hostel parcel queue.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center rounded-full bg-[#7a3e22] px-5 py-2.5 text-sm font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
            >
              Back to home
            </Link>
            <Link
              href="/login"
              className="liquid-glass-subtle inline-flex min-h-[44px] items-center rounded-full px-5 py-2.5 text-sm font-medium text-[#7a3e22] transition hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
            >
              Open sign in
            </Link>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
