import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  evaluateWindow,
  findAvailableWindowsInRange,
  formatTime12h,
  generateTimeOptionsIst,
  istDateTimeToIso,
} from "./slots.ts";

describe("flexible IST delivery scheduling", () => {
  it("converts IST date/time accurately to UTC ISO", () => {
    assert.equal(
      istDateTimeToIso("2027-01-03", "14:30"),
      "2027-01-03T09:00:00.000Z"
    );
    assert.equal(formatTime12h("14:30"), "2:30 PM");
    assert.equal(formatTime12h("09:00"), "9:00 AM");
  });

  it("generates 15-minute increments across configurable operating hours", () => {
    const opts = generateTimeOptionsIst("09:00", "11:00", 15);
    assert.deepEqual(opts, [
      "09:00",
      "09:15",
      "09:30",
      "09:45",
      "10:00",
      "10:15",
      "10:30",
      "10:45",
      "11:00",
    ]);
  });

  it("allows custom daytime windows outside the old 5 PM-10 PM limit", () => {
    const now = new Date("2027-01-02T05:00:00.000Z"); // 10:30 AM IST
    const w = evaluateWindow({
      dateStr: "2027-01-02",
      startTimeIst: "11:00",
      openTime: "09:00",
      closeTime: "22:00",
      capacity: 5,
      existingSlots: [],
      now,
    });
    assert.equal(w.available, true);
    assert.equal(w.label, "11:00 AM–12:00 PM IST");
  });

  it("rejects past windows and respects operating hours and capacity", () => {
    const now = new Date("2027-01-02T08:00:00.000Z"); // 1:30 PM IST
    const past = evaluateWindow({
      dateStr: "2027-01-02",
      startTimeIst: "12:00",
      openTime: "09:00",
      closeTime: "22:00",
      capacity: 5,
      existingSlots: [],
      now,
    });
    assert.equal(past.available, false);
    assert.match(past.reason ?? "", /passed/i);

    const outside = evaluateWindow({
      dateStr: "2027-01-03",
      startTimeIst: "07:00",
      openTime: "09:00",
      closeTime: "22:00",
      capacity: 5,
      existingSlots: [],
      now,
    });
    assert.equal(outside.available, false);
    assert.match(outside.reason ?? "", /operating hours/i);

    const full = evaluateWindow({
      dateStr: "2027-01-03",
      startTimeIst: "14:00",
      openTime: "09:00",
      closeTime: "22:00",
      capacity: 1,
      existingSlots: [
        {
          parcel_id: "other-1",
          starts_at: "2027-01-03T08:30:00.000Z", // 2:00 PM IST
          ends_at: "2027-01-03T09:30:00.000Z",   // 3:00 PM IST
        },
      ],
      now,
    });
    assert.equal(full.available, false);
    assert.match(full.reason ?? "", /full/i);
  });

  it("finds a valid 1-hour slot inside a multi-hour availability range and suggests alternatives when full", () => {
    const now = new Date("2027-01-02T05:00:00.000Z");
    const result = findAvailableWindowsInRange({
      dateStr: "2027-01-03",
      rangeStartIst: "14:00",
      rangeEndIst: "16:00",
      openTime: "09:00",
      closeTime: "22:00",
      capacity: 1,
      existingSlots: [
        {
          parcel_id: "other-1",
          starts_at: "2027-01-03T08:30:00.000Z", // 2:00 PM - 3:00 PM IST occupied
          ends_at: "2027-01-03T09:30:00.000Z",
        },
      ],
      now,
    });
    assert.ok(result.recommended);
    assert.equal(result.recommended?.startTimeIst, "15:00");
    assert.equal(result.recommended?.endTimeIst, "16:00");
  });
});
