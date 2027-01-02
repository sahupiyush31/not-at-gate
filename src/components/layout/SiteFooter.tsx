"use client";

import Link from "next/link";
import { openConsentPreferences } from "@/components/legal/ConsentBanner";

export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="liquid-glass mt-auto rounded-none border-x-0 border-b-0 py-7 text-xs text-[#834b30]">
      <div className="mx-auto flex max-w-5xl flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6">
        <p>
          &copy; {year} Not At Gate &bull; Bengaluru, India. All rights
          reserved.
        </p>

        <nav
          aria-label="Legal and privacy links"
          className="flex flex-wrap items-center gap-x-5 gap-y-2"
        >
          <Link
            href="/privacy"
            className="font-medium text-[#7a3e22] transition hover:text-[#5c2d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
          >
            Privacy Policy
          </Link>
          <Link
            href="/terms"
            className="font-medium text-[#7a3e22] transition hover:text-[#5c2d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
          >
            Terms &amp; Conditions
          </Link>
          <Link
            href="/cookies"
            className="font-medium text-[#7a3e22] transition hover:text-[#5c2d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
          >
            Cookie Policy
          </Link>
          <a
            href="mailto:piyushsahu4629@gmail.com"
            className="font-medium text-[#7a3e22] transition hover:text-[#5c2d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
          >
            Contact: piyushsahu4629@gmail.com
          </a>
          <button
            type="button"
            onClick={openConsentPreferences}
            className="font-medium text-[#7a3e22] underline underline-offset-2 transition hover:text-[#5c2d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
          >
            Cookie Settings
          </button>
        </nav>
      </div>
    </footer>
  );
}
