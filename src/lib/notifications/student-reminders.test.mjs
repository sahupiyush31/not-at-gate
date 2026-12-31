import test from "node:test";
import assert from "node:assert/strict";
import {
  buildStudentReminders,
  formatWarehouseAge,
  getParcelAgeHours,
} from "./student-reminders.ts";

const NOW = Date.parse("2026-12-31T12:00:00.000Z");

const HOSTELS = [
  {
    id: "h1",
    name: "Narmada Hostel",
    building_code: "NH1",
    address: null,
    is_active: true,
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
  },
];

function makeParcel(overrides) {
  return {
    id: "p1",
    student_id: "u1",
    recipient_email: "student@example.com",
    hostel_id: "h1",
    room_label: "204-B",
    tracking_number: "AWB-1001",
    carrier: "Amazon",
    status: "ready_for_dispatch",
    runner_id: null,
    urgent_requested_at: null,
    created_by: "c1",
    created_at: "2026-12-31T10:00:00.000Z",
    updated_at: "2026-12-31T10:00:00.000Z",
    dispatched_at: null,
    delivered_at: null,
    ...overrides,
  };
}

test("student warehouse reminders", async (t) => {
  await t.test("computes age hours and readable labels", () => {
    assert.equal(getParcelAgeHours("2026-12-31T11:30:00.000Z", NOW), 0);
    assert.equal(getParcelAgeHours("2026-12-30T10:00:00.000Z", NOW), 26);
    assert.equal(formatWarehouseAge(0), "just arrived");
    assert.equal(formatWarehouseAge(5), "5h ago");
    assert.equal(formatWarehouseAge(26), "1d 2h ago");
    assert.equal(formatWarehouseAge(48), "2d ago");
  });

  await t.test("excludes delivered and cancelled parcels", () => {
    const reminders = buildStudentReminders(
      [
        makeParcel({ id: "p-del", status: "delivered" }),
        makeParcel({ id: "p-can", status: "cancelled" }),
        makeParcel({ id: "p-act", status: "received" }),
      ],
      [],
      HOSTELS,
      NOW
    );
    assert.equal(reminders.length, 1);
    assert.equal(reminders[0].parcelId, "p-act");
    assert.equal(reminders[0].hostelName, "Narmada Hostel");
    assert.match(reminders[0].message, /warehouse of Narmada Hostel/);
  });

  await t.test("prioritizes urgent, then 48h+, then 24h+, then new", () => {
    const reminders = buildStudentReminders(
      [
        makeParcel({
          id: "p-new",
          created_at: "2026-12-31T11:00:00.000Z",
          tracking_number: "NEW-1",
        }),
        makeParcel({
          id: "p-24",
          created_at: "2026-12-30T08:00:00.000Z",
          tracking_number: "WAIT-24",
        }),
        makeParcel({
          id: "p-48",
          created_at: "2026-12-29T00:00:00.000Z",
          tracking_number: "OVER-48",
        }),
        makeParcel({
          id: "p-urg",
          created_at: "2026-12-31T11:50:00.000Z",
          urgent_requested_at: "2026-12-31T11:55:00.000Z",
          tracking_number: "URG-1",
        }),
      ],
      [],
      HOSTELS,
      NOW
    );

    assert.deepEqual(
      reminders.map((r) => r.trackingNumber),
      ["URG-1", "OVER-48", "WAIT-24", "NEW-1"]
    );
    assert.deepEqual(
      reminders.map((r) => r.severity),
      ["urgent", "overdue", "reminder", "new"]
    );
  });

  await t.test("marks parcels with an active booked slot and never leaks PINs", () => {
    const reminders = buildStudentReminders(
      [
        makeParcel({
          id: "p-slot",
          created_at: "2026-12-29T00:00:00.000Z",
          tracking_number: "SLOT-99",
        }),
      ],
      [
        {
          id: "s1",
          parcel_id: "p-slot",
          student_id: "u1",
          hostel_id: "h1",
          starts_at: "2026-12-31T13:00:00.000Z",
          ends_at: "2026-12-31T14:00:00.000Z",
          status: "booked",
          created_at: "2026-12-31T08:00:00.000Z",
        },
      ],
      HOSTELS,
      NOW
    );

    assert.equal(reminders[0].hasBookedSlot, true);
    assert.match(reminders[0].message, /slot is confirmed/);
    assert.equal("pin" in reminders[0], false);
  });
});
