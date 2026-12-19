import Link from "next/link";
import {
  getCurrentUserWithProfile,
  getProfileHomePath,
  isAccountApprovedAndCurrent,
} from "@/lib/auth/require-role";
import { BrandMark } from "@/components/layout/BrandMark";
import { SiteFooter } from "@/components/layout/SiteFooter";

const STEPS = [
  {
    step: "01",
    title: "Parcel arrives at hostel desk",
    description:
      "When a courier drops off your package while you're in class or away, the desk caretaker logs it and notifies you.",
  },
  {
    step: "02",
    title: "Pick an evening window",
    description:
      "Choose a 1-hour slot between 5 PM and 10 PM, or tap Deliver Now when you need it urgently.",
  },
  {
    step: "03",
    title: "Track the runner",
    description:
      "See live status updates as a runner picks up your parcel and heads to your room.",
  },
  {
    step: "04",
    title: "Confirm with your 4-digit PIN",
    description:
      "Share your private 4-digit PIN at your door to verify and complete the handoff.",
  },
];

export default async function LandingPage() {
  const session = await getCurrentUserWithProfile();
  const isApproved = session
    ? isAccountApprovedAndCurrent(session.profile)
    : false;
  const consoleHref = session ? getProfileHomePath(session.profile) : "/login";
  const ctaLabel = !session
    ? "Sign In"
    : isApproved
      ? "My Parcels"
      : "Approval Pending";

  return (
    <div className="flex min-h-screen flex-col text-[#3b2114]">
      <header className="liquid-glass sticky top-0 z-40 rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <BrandMark subtitle="Hostels & PGs" />

          <Link
            href={consoleHref}
            className="inline-flex min-h-[38px] items-center rounded-full bg-[#7a3e22] px-4 py-2 text-xs font-semibold text-[#fdfbf3] shadow-sm transition hover:bg-[#63311a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
          >
            {ctaLabel}
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-20 pt-12 sm:px-6 sm:pt-20">
        <div className="liquid-glass max-w-2xl rounded-3xl p-6 sm:p-9">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#834b30]">
            Free for everyone &bull; Hostels, PGs &amp; campuses
          </p>

          <h1 className="mt-4 text-4xl font-bold tracking-tight text-[#3b2114] sm:text-5xl">
            Never miss a courier{" "}
            <span className="text-[#7a3e22]">while you&apos;re away.</span>
          </h1>

          <p className="mt-5 text-base leading-relaxed text-[#5c3a28] sm:text-lg">
            Not At Gate holds your deliveries safely at your hostel desk and
            brings them to your room in the evening—or right away when you
            need them. Completely free, verified with a 4-digit PIN at your
            door.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href={consoleHref}
              className="inline-flex min-h-[44px] items-center rounded-full bg-[#7a3e22] px-6 py-3 text-sm font-semibold text-[#fdfbf3] shadow-sm transition hover:bg-[#63311a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
            >
              {!session
                ? "Get Started"
                : isApproved
                  ? "Open Dashboard"
                  : "Approval Pending"}
            </Link>

            <a
              href="#how-it-works"
              className="liquid-glass-subtle inline-flex min-h-[44px] items-center rounded-full px-5 py-3 text-sm font-medium text-[#7a3e22] transition hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
            >
              How it works
            </a>
          </div>
        </div>

        <section
          id="how-it-works"
          className="liquid-glass mt-12 rounded-3xl p-6 sm:p-9"
        >
          <div className="max-w-xl">
            <h2 className="text-2xl font-bold tracking-tight text-[#3b2114] sm:text-3xl">
              How Not At Gate works
            </h2>
            <p className="mt-1.5 text-sm text-[#6b4430]">
              Simple parcel pickup and room delivery built for daily life.
            </p>
          </div>

          <ol className="mt-6 divide-y divide-[#ebd9cb]/80 border-t border-[#ebd9cb]/80">
            {STEPS.map((item) => (
              <li
                key={item.step}
                className="grid gap-2 py-5 sm:grid-cols-12 sm:items-baseline sm:gap-6"
              >
                <span className="font-mono text-xs font-semibold text-[#7a3e22] sm:col-span-2">
                  {item.step}
                </span>
                <h3 className="text-base font-semibold text-[#3b2114] sm:col-span-4">
                  {item.title}
                </h3>
                <p className="text-sm leading-relaxed text-[#5c3a28] sm:col-span-6">
                  {item.description}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section className="liquid-glass mt-8 flex flex-col items-start justify-between gap-4 rounded-3xl p-6 sm:flex-row sm:items-center sm:p-7">
          <div>
            <h3 className="text-sm font-semibold text-[#3b2114]">
              Private &amp; free for every resident
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#6b4430]">
              No delivery fees, no package contents recorded, and only you can
              see your parcel history and handoff PIN.
            </p>
          </div>
          <Link
            href={consoleHref}
            className="liquid-glass-subtle inline-flex min-h-[40px] shrink-0 items-center rounded-full px-4 py-2 text-xs font-semibold text-[#7a3e22] transition hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
          >
            {!session ? "Sign In" : isApproved ? "Go to Dashboard" : "Approval Pending"}
          </Link>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
