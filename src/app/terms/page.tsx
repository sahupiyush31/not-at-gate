import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/legal/LegalPageShell";

export const metadata: Metadata = {
  title: "Terms & Conditions — Not At Gate",
  description:
    "Terms of use for residents, caretakers, and delivery runners using Not At Gate.",
};

export default function TermsPage() {
  return (
    <LegalPageShell
      title="Terms & Conditions"
      subtitle="Rules and responsibilities for using the Not At Gate parcel handoff platform."
      lastUpdated="December 3, 2026"
    >
      <section>
        <h2 className="text-base font-semibold text-white">
          1. Acceptance &amp; Eligibility
        </h2>
        <p className="mt-2">
          By signing in to or using Not At Gate, you agree to these Terms &amp;
          Conditions and our{" "}
          <Link
            href="/privacy"
            className="text-[#7a3e22] underline underline-offset-2 hover:text-[#5c2d17]"
          >
            Privacy Policy
          </Link>
          . Resident access is open to anyone with a valid email address. Staff
          and runner access requires explicit administrator approval.
        </p>
      </section>

      <section>
        <h2 className="text-base font-semibold text-white">
          2. Free Service &amp; Payments (Refund Policy on Hold)
        </h2>
        <p className="mt-2">
          Not At Gate is currently provided free of charge to hostel and PG
          residents. Because no payments or fees are collected through this
          platform at this time, a separate Refund Policy is not applicable and
          is on hold unless paid features are introduced in the future.
        </p>
      </section>

      <section>
        <h2 className="text-base font-semibold text-white">
          3. Handoff PIN &amp; User Responsibilities
        </h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-zinc-300">
          <li>
            Keep your 4-digit delivery PIN confidential and share it with the
            delivery runner only at the moment of physical handoff.
          </li>
          <li>
            Provide accurate hostel and room details so runners can locate you
            during your booked evening slot or urgent delivery.
          </li>
          <li>
            Do not use Not At Gate to receive illegal, hazardous, perishable,
            or university-prohibited items.
          </li>
          <li>
            Staff and runners must handle parcels carefully and must not open
            or tamper with any package.
          </li>
        </ul>
      </section>

      <section>
        <h2 className="text-base font-semibold text-white">
          4. Limitation of Liability
        </h2>
        <p className="mt-2">
          Not At Gate facilitates last-mile campus handoff between the hostel
          intake desk and your room. The original merchant or external courier
          remains responsible for item quality, packaging, and damage occurring
          prior to intake. To the fullest extent permitted under Indian law,
          Not At Gate is provided on an &ldquo;as-is&rdquo; basis without
          warranties of uninterrupted availability.
        </p>
      </section>

      <section>
        <h2 className="text-base font-semibold text-white">
          5. Account Suspension &amp; Governing Law
        </h2>
        <p className="mt-2">
          We reserve the right to suspend or revoke access for misuse,
          impersonation, or repeated PIN abuse. These terms are governed by the
          laws of India, with exclusive jurisdiction in Bengaluru, Karnataka.
        </p>
      </section>
    </LegalPageShell>
  );
}
