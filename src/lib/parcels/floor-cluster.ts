import type { Hostel, Parcel } from "@/types/database";

export interface ParsedRoomLocation {
  block: string;
  floor: number;
  floorLabel: string;
  roomNumber: number;
  raw: string;
}

export interface FloorCluster {
  floor: number;
  floorLabel: string;
  parcels: Parcel[];
}

export interface HostelCluster {
  hostelId: string;
  hostelName: string;
  urgentCount: number;
  totalCount: number;
  floors: FloorCluster[];
}

/**
 * Parses room identifiers into sortable floor + room numbers.
 * Examples:
 * - "B1016" -> block "B", floor 10, room 16
 * - "A402"  -> block "A", floor 4, room 2
 * - "314-B" -> block "B", floor 3, room 14
 * - "G05"   -> block "G", floor 0, room 5
 */
export function parseRoomLocation(roomLabel: string): ParsedRoomLocation {
  const raw = (roomLabel ?? "").trim().toUpperCase();

  // Ground floor formats: G05, GF-12, G-2
  const groundMatch = raw.match(/^(?:G|GF)[\s-]*(\d{1,3})$/);
  if (groundMatch) {
    return {
      block: "G",
      floor: 0,
      floorLabel: "Ground Floor",
      roomNumber: Number(groundMatch[1]),
      raw,
    };
  }

  // Block + 4-digit room: B1016 -> floor 10, room 16
  const block4Match = raw.match(/^([A-Z])[\s-]*(\d{2})(\d{2})$/);
  if (block4Match) {
    const floor = Number(block4Match[2]);
    return {
      block: block4Match[1],
      floor,
      floorLabel: floor === 0 ? "Ground Floor" : `Floor ${floor}`,
      roomNumber: Number(block4Match[3]),
      raw,
    };
  }

  // Block + 3-digit room: B314 -> floor 3, room 14
  const block3Match = raw.match(/^([A-Z])[\s-]*(\d)(\d{2})$/);
  if (block3Match) {
    const floor = Number(block3Match[2]);
    return {
      block: block3Match[1],
      floor,
      floorLabel: floor === 0 ? "Ground Floor" : `Floor ${floor}`,
      roomNumber: Number(block3Match[3]),
      raw,
    };
  }

  // Room + optional block suffix: 314-B or 1016A
  const numFirst4Match = raw.match(/^(\d{2})(\d{2})[\s-]*([A-Z]?)$/);
  if (numFirst4Match) {
    const floor = Number(numFirst4Match[1]);
    return {
      block: numFirst4Match[3] || "",
      floor,
      floorLabel: floor === 0 ? "Ground Floor" : `Floor ${floor}`,
      roomNumber: Number(numFirst4Match[2]),
      raw,
    };
  }

  const numFirst3Match = raw.match(/^(\d)(\d{2})[\s-]*([A-Z]?)$/);
  if (numFirst3Match) {
    const floor = Number(numFirst3Match[1]);
    return {
      block: numFirst3Match[3] || "",
      floor,
      floorLabel: floor === 0 ? "Ground Floor" : `Floor ${floor}`,
      roomNumber: Number(numFirst3Match[2]),
      raw,
    };
  }

  // Fallback: extract first numeric chunk as room number
  const anyNum = raw.match(/(\d+)/);
  return {
    block: "",
    floor: 999,
    floorLabel: "Unassigned Floor",
    roomNumber: anyNum ? Number(anyNum[1]) : 9999,
    raw,
  };
}

/**
 * Clusters active delivery parcels hierarchically:
 * Hostel Building -> Floor -> Room Number (urgent stops surfaced first within each floor/hostel).
 */
export function clusterParcelsForRunner(
  parcels: Parcel[],
  hostels: Hostel[]
): HostelCluster[] {
  const hostelMap = new Map(hostels.map((h) => [h.id, h.name]));
  const byHostel = new Map<string, Parcel[]>();

  for (const parcel of parcels) {
    const list = byHostel.get(parcel.hostel_id) ?? [];
    list.push(parcel);
    byHostel.set(parcel.hostel_id, list);
  }

  const clusters: HostelCluster[] = [];

  for (const [hostelId, hostelParcels] of byHostel.entries()) {
    const byFloor = new Map<number, { label: string; parcels: Parcel[] }>();
    let urgentCount = 0;

    for (const p of hostelParcels) {
      if (p.urgent_requested_at) urgentCount += 1;
      const parsed = parseRoomLocation(p.room_label);
      const existing = byFloor.get(parsed.floor);
      if (existing) {
        existing.parcels.push(p);
      } else {
        byFloor.set(parsed.floor, { label: parsed.floorLabel, parcels: [p] });
      }
    }

    const floors: FloorCluster[] = Array.from(byFloor.entries())
      .sort(([floorA], [floorB]) => floorA - floorB)
      .map(([floor, group]) => ({
        floor,
        floorLabel: group.label,
        parcels: group.parcels.sort((a, b) => {
          const aUrg = a.urgent_requested_at ? 1 : 0;
          const bUrg = b.urgent_requested_at ? 1 : 0;
          if (aUrg !== bUrg) return bUrg - aUrg;
          const pa = parseRoomLocation(a.room_label);
          const pb = parseRoomLocation(b.room_label);
          if (pa.roomNumber !== pb.roomNumber) {
            return pa.roomNumber - pb.roomNumber;
          }
          return pa.raw.localeCompare(pb.raw);
        }),
      }));

    clusters.push({
      hostelId,
      hostelName: hostelMap.get(hostelId) ?? "Hostel",
      urgentCount,
      totalCount: hostelParcels.length,
      floors,
    });
  }

  return clusters.sort((a, b) => {
    if (a.urgentCount !== b.urgentCount) return b.urgentCount - a.urgentCount;
    return a.hostelName.localeCompare(b.hostelName);
  });
}
