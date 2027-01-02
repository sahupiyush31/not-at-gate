import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clusterParcelsForRunner,
  parseRoomLocation,
} from "./floor-cluster.ts";

describe("runner floor clustering", () => {
  it("parses floor and room numbers from common hostel formats", () => {
    assert.deepEqual(parseRoomLocation("B1016"), {
      block: "B",
      floor: 10,
      floorLabel: "Floor 10",
      roomNumber: 16,
      raw: "B1016",
    });
    assert.deepEqual(parseRoomLocation("314-B"), {
      block: "B",
      floor: 3,
      floorLabel: "Floor 3",
      roomNumber: 14,
      raw: "314-B",
    });
    assert.deepEqual(parseRoomLocation("G05"), {
      block: "G",
      floor: 0,
      floorLabel: "Ground Floor",
      roomNumber: 5,
      raw: "G05",
    });
    assert.equal(parseRoomLocation("A402").floor, 4);
  });

  it("clusters parcels hierarchically by Hostel -> Floor -> Room", () => {
    const hostels = [
      { id: "h1", name: "Alpha Hostel" },
      { id: "h2", name: "Beta Hostel" },
    ];
    const parcels = [
      { id: "1", hostel_id: "h1", room_label: "B1016", urgent_requested_at: null },
      { id: "2", hostel_id: "h1", room_label: "B204", urgent_requested_at: null },
      { id: "3", hostel_id: "h1", room_label: "B1002", urgent_requested_at: null },
      { id: "4", hostel_id: "h2", room_label: "A101", urgent_requested_at: "2027-01-02T05:00:00Z" },
    ];

    const clusters = clusterParcelsForRunner(parcels, hostels);
    assert.equal(clusters.length, 2);
    // Beta Hostel has an urgent parcel so it surfaces first
    assert.equal(clusters[0].hostelName, "Beta Hostel");
    assert.equal(clusters[1].hostelName, "Alpha Hostel");
    assert.deepEqual(
      clusters[1].floors.map((f) => f.floor),
      [2, 10]
    );
    assert.deepEqual(
      clusters[1].floors[1].parcels.map((p) => p.room_label),
      ["B1002", "B1016"]
    );
  });
});
