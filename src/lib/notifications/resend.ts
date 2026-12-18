import { Resend } from "resend";

export type NotificationEvent =
  | "parcel_received"
  | "slot_confirmed"
  | "urgent_acknowledged"
  | "parcel_delivered"
  | "staff_status_updated";

interface SendNotificationEmailParams {
  to: string;
  event: NotificationEvent;
  trackingNumber?: string;
  hostelName?: string;
  slotWindow?: string;
  staffRoleLabel?: string;
  idempotencyKey?: string;
}

const SUBJECTS: Record<NotificationEvent, string> = {
  parcel_received: "Not At Gate: Your parcel has arrived at the hub",
  slot_confirmed: "Not At Gate: Evening delivery window confirmed",
  urgent_acknowledged: "Not At Gate: Urgent Deliver Now! request queued",
  parcel_delivered: "Not At Gate: Parcel handoff completed",
  staff_status_updated: "Not At Gate: Staff account status updated",
};

function buildHtml(params: SendNotificationEmailParams): string {
  const { event, trackingNumber, hostelName, slotWindow, staffRoleLabel } =
    params;

  const details: string[] = [];
  if (trackingNumber) details.push(`<li><strong>Tracking:</strong> ${escapeHtml(trackingNumber)}</li>`);
  if (hostelName) details.push(`<li><strong>Hostel Hub:</strong> ${escapeHtml(hostelName)}</li>`);
  if (slotWindow) details.push(`<li><strong>Window:</strong> ${escapeHtml(slotWindow)}</li>`);
  if (staffRoleLabel) details.push(`<li><strong>Role:</strong> ${escapeHtml(staffRoleLabel)}</li>`);

  const introMap: Record<NotificationEvent, string> = {
    parcel_received:
      "Your parcel has been logged at the campus intake hub. Open your Not At Gate dashboard to pick an evening delivery slot or tap Deliver Now! and view your 4-digit handoff PIN.",
    slot_confirmed:
      "Your 1-hour evening delivery window is confirmed. Keep your 4-digit handoff PIN ready in the Not At Gate dashboard when the runner arrives.",
    urgent_acknowledged:
      "Your Deliver Now! request is live on the assigned runner's dispatch queue.",
    parcel_delivered:
      "Your parcel handoff was verified with your 4-digit PIN and marked as delivered.",
    staff_status_updated:
      "An administrator has updated your Not At Gate staff access.",
  };

  return `
    <div style="font-family:Inter,system-ui,sans-serif;background:#fdfbf3;color:#3b2114;padding:24px;border-radius:12px;border:1px solid #ebd9cb;max-width:540px;">
      <p style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#7a3e22;font-weight:700;margin:0 0 8px;">Not At Gate</p>
      <h2 style="margin:0 0 12px;font-size:20px;color:#3b2114;">${escapeHtml(SUBJECTS[event])}</h2>
      <p style="margin:0 0 16px;color:#5c3a28;line-height:1.5;">${escapeHtml(introMap[event])}</p>
      ${details.length > 0 ? `<ul style="margin:0 0 16px;padding-left:18px;color:#3b2114;line-height:1.6;">${details.join("")}</ul>` : ""}
      <p style="margin:0;font-size:12px;color:#834b30;">For security, your 4-digit handoff PIN is never sent by email. View it only inside your authenticated Not At Gate dashboard.</p>
    </div>
  `;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export async function sendNotificationEmail(
  params: SendNotificationEmailParams
): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || apiKey === "re_xxxxxxxxxxxxxxxxx") {
    return { sent: false, skipped: true };
  }

  const resend = new Resend(apiKey);
  const from =
    process.env.RESEND_FROM_EMAIL ?? "Not At Gate <onboarding@resend.dev>";

  try {
    const { error } = await resend.emails.send(
      {
        from,
        to: params.to,
        subject: SUBJECTS[params.event],
        html: buildHtml(params),
      },
      params.idempotencyKey
        ? { idempotencyKey: params.idempotencyKey }
        : undefined
    );

    if (error) {
      return { sent: false, error: error.message };
    }
    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : "Unknown email error",
    };
  }
}
