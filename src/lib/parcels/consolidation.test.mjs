import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildConsolidationGroupId,
  consolidateParcelsByWindow,
} from "./consolidation.ts";

function makeParcel(overrides) {
  return {
    id: "p1",
    student_id: "s1",
    recipient_email: "student@stud.snpsu.edu.in",
    hostel_id: "h1",
    room_label: "B1016",
    tracking_number: "AWB-1",
    carrier: "Amazon",
    status: "ready_for_dispatch",
    runner_id: "r1",
    urgent_requested_at: null,
    created_by: "c1",
    created_at: "2027-01-02T05:00:00Z",
    updated_at: "2027-01-02T05:00:00Z",
    dispatched_at: null,
    delivered_at: null,
    ...overrides,
  };
}

describe("multi-parcel delivery consolidation", () => {
  it("groups parcels for the same student and same delivery window", () => {
    const start = "2027-01-02T12:30:00.000Z";
    const end = "2027-01-02T13:30:00.000Z";
    const batches = consolidateParcelsByWindow(
      [
        makeParcel({ id: "p1", tracking_number: "AWB-1" }),
        makeParcel({ id: "p2", tracking_number: "AWB-2", urgent_requested_at: "2027-01-02T06:00:00Z" }),
        makeParcel({ id: "p3", tracking_number: "AWB-3", student_id: "s2" }),
        makeParcel({ id: "p4", tracking_number: "AWB-4", status: "delivered" }),
      ],
      [
        {
          id: "slot-1",
          parcel_id: "p1",
          student_id: "s1",
          hostel_id: "h1",
          starts_at: start,
          ends_at: end,
          status: "booked",
          created_at: start,
        },
        {
          id: "slot-2",
          parcel_id: "p2",
          student_id: "s1",
          hostel_id: "h1",
          starts_at: start,
          ends_at: end,
          status: "booked",
          created_at: start,
        },
        {
          id: "slot-3",
          parcel_id: "p3",
          student_id: "s2",
          hostel_id: "h1",
          starts_at: start,
          ends_at: end,
          status: "booked",
          created_at: start,
        },
      ]
    );

    assert.equal(batches.length, 2);
    const s1Batch = batches.find((b) => b.studentId === "s1");
    assert.ok(s1Batch);
    assert.equal(s1Batch.groupId, buildConsolidationGroupId("s1", "h1", start));
    assert.equal(s1Batch.parcels.length, 2);
    assert.equal(s1Batch.isUrgent, true);
  });
});
