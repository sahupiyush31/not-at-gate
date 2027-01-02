import type { Metadata } from "next";
import { LegalPageShell } from "@/components/legal/LegalPageShell";

export const metadata: Metadata = {
  title: "Privacy Policy — Not At Gate",
  description:
    "How Not At Gate collects, uses, protects, and deletes personal data in compliance with India's Digital Personal Data Protection (DPDP) Act, 2023.",
};

export default function PrivacyPolicyPage() {
  return (
    <LegalPageShell
      title="Privacy Policy"
      subtitle="Prepared in accordance with India's Digital Personal Data Protection (DPDP) Act, 2023."
      lastUpdated="January 2, 2027"
    >
      <section>
        <h2 className="text-base font-semibold text-white">
          1. Data Fiduciary &amp; Scope
        </h2>
        <p className="mt-2">
          Not At Gate (&ldquo;we&rdquo;, &ldquo;our&rdquo;, &ldquo;the
          platform&rdquo;) is a parcel handoff service operated for residents in
          hostels, PGs, and campuses across Bengaluru, India. This policy
          explains how we process personal data when you sign in, receive
          parcels, schedule deliveries, or operate as authorized staff.
        </p>
      </section>

      <section>
        <h2 className="text-base font-semibold text-white">
          2. Personal Data We Collect &amp; Purpose Limitation
        </h2>
        <p className="mt-2">
          We follow data minimization and collect only the data strictly
          required to verify identity and complete parcel handoffs:
        </p>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-zinc-300">
          <li>
            <strong>Account &amp; Contact Information:</strong> Your registered
            email address, used solely for passwordless sign-in and parcel
            status notifications.
          </li>
          <li>
            <strong>Campus Routing Details:</strong> Assigned hostel or PG
            building and room label, used by caretakers and delivery runners to
            deliver your parcel.
          </li>
          <li>
            <strong>Parcel Metadata:</strong> Courier tracking/AWB number,
            carrier name (optional), delivery slot window, and urgent handoff
            requests. We do <strong>not</strong> inspect, open, or record
            package contents.
          </li>
          <li>
            <strong>Handoff Security PIN:</strong> A randomly generated 4-digit
            PIN encrypted with AES-256-GCM at rest. It is never sent via email
            and becomes inactive once delivery is confirmed.
          </li>
        </ul>
      </section>

      <section>
        <h2 className="text-base font-semibold text-white">
          3. Lawful Basis &amp; Consent (DPDP Act, 2023)
        </h2>
        <p className="mt-2">
          Under the Digital Personal Data Protection Act, 2023, we process your
          personal data based on your explicit, informed consent when you sign
          in and use the service, and for the specified purpose of facilitating
          requested campus parcel deliveries. We do not sell personal data,
          serve targeted advertisements, or run behavioural tracking.
        </p>
      </section>

      <section>
        <h2 className="text-base font-semibold text-white">
          4. Third-Party Services &amp; Data Processors
        </h2>
        <p className="mt-2">
          Not At Gate relies on the following vetted infrastructure providers to
          deliver the service:
        </p>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-zinc-300">
          <li>
            <strong>Supabase:</strong> Authentication, PostgreSQL database,
            Row-Level Security (RLS), and real-time status updates.
          </li>
          <li>
            <strong>In-App &amp; Optional Browser Reminders:</strong> Reminds
            students when a parcel is waiting in their hostel/PG warehouse
            (tracking number and hostel name only—never 4-digit PINs).
          </li>
          <li>
            <strong>Telegram Bot API (Optional Staff Alerts):</strong> Sends
            operational hub alerts (tracking number and hostel name only—never
            student PINs).
          </li>
          <li>
            <strong>Hosting Infrastructure (Render):</strong> Serves the web
            application and voice backend over encrypted HTTPS connections.
          </li>
        </ul>
      </section>

      <section>
        <h2 className="text-base font-semibold text-white">
          5. Data Security &amp; Retention
        </h2>
        <p className="mt-2">
          Access to parcel records is strictly enforced at the database level
          using Row-Level Security so students only see their own parcels,
          runners only see deliveries for their assigned hostels, and super
          admins cannot view student parcel timelines or PINs. Delivery PINs
          expire automatically and are locked after 5 failed attempts. We retain
          account and delivery history only as long as your account remains
          active or as needed to resolve delivery disputes.
        </p>
      </section>

      <section>
        <h2 className="text-base font-semibold text-white">
          6. Your Rights as a Data Principal (DPDP Act, 2023)
        </h2>
        <p className="mt-2">You have the right to:</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-zinc-300">
          <li>
            <strong>Access &amp; Summary:</strong> View your active and
            historical parcel records directly in your dashboard.
          </li>
          <li>
            <strong>Correction &amp; Update:</strong> Request correction of
            inaccurate profile or hostel assignment details.
          </li>
          <li>
            <strong>Erasure &amp; Consent Withdrawal:</strong> Withdraw consent
            or request deletion of your account and personal data (subject to
            completion of any active parcel handoffs).
          </li>
          <li>
            <strong>Grievance Redressal:</strong> Contact our Grievance Officer
            for any privacy concern or complaint.
          </li>
        </ul>
      </section>

      <section>
        <h2 className="text-base font-semibold text-white">
          7. Grievance Officer &amp; Contact
        </h2>
        <p className="mt-2">
          For privacy requests, data deletion, or grievances under the DPDP Act,
          2023, please contact the Not At Gate Operations &amp; Grievance Desk at{" "}
          <a
            href="mailto:piyushsahu4629@gmail.com"
            className="text-[#7a3e22] underline underline-offset-2 hover:text-[#5c2d17]"
          >
            piyushsahu4629@gmail.com
          </a>{" "}
          (Bengaluru, India). We aim to acknowledge and
          resolve requests within 7 working days.
        </p>
      </section>
    </LegalPageShell>
  );
}
