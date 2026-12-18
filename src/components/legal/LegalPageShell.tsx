import Link from "next/link";
import { BrandMark } from "@/components/layout/BrandMark";
import { SiteFooter } from "@/components/layout/SiteFooter";

interface LegalPageShellProps {
  title: string;
  subtitle: string;
  lastUpdated: string;
  children: React.ReactNode;
}

export function LegalPageShell({
  title,
  subtitle,
  lastUpdated,
  children,
}: LegalPageShellProps) {
  return (
    <div className="flex min-h-screen flex-col text-[#3b2114]">
      <header className="liquid-glass sticky top-0 z-40 rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5 sm:px-6">
          <BrandMark subtitle="Hostels & PGs" />

          <Link
            href="/"
            className="liquid-glass-subtle rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#7a3e22] transition hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
          >
            Back to Home
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
        <div className="liquid-glass rounded-3xl p-6 sm:p-10">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#7a3e22]">
            Legal &amp; Compliance
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#3b2114] sm:text-3xl">
            {title}
          </h1>
          <p className="mt-2 text-sm text-[#5c3a28]">{subtitle}</p>
          <p className="mt-2 text-xs text-[#834b30]">
            Last updated: {lastUpdated}
          </p>

          <div className="mt-8 space-y-8 border-t border-[#ebd9cb]/80 pt-8 text-sm leading-relaxed text-[#5c3a28] [&_h2]:text-[#3b2114] [&_strong]:text-[#3b2114] [&_ul]:text-[#5c3a28]">
            {children}
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
