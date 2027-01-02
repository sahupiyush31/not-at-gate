export type UserRole =
  | "student"
  | "pending_staff"
  | "delivery_runner"
  | "caretaker"
  | "super_admin";

export type RequestedRole = "student" | "delivery_runner" | "caretaker";

export type VerificationDocType =
  | "aadhaar"
  | "fee_receipt"
  | "id_card"
  | "pan";

export type VerificationStatus = "pending" | "approved" | "rejected";

export type ParcelStatus =
  | "received"
  | "ready_for_dispatch"
  | "in_transit"
  | "delivered"
  | "exception"
  | "cancelled";

export type SlotStatus = "booked" | "completed" | "cancelled";

export type ParcelEventType =
  | "intake"
  | "slot_booked"
  | "urgent_requested"
  | "runner_assigned"
  | "delivery_attempted"
  | "delivered"
  | "exception"
  | "cancelled";

export interface Profile {
  id: string;
  email: string;
  display_name: string | null;
  role: UserRole;
  requested_role?: RequestedRole | null;
  date_of_birth?: string | null;
  is_adult_confirmed?: boolean;
  verification_status?: VerificationStatus;
  documents_submitted_at?: string | null;
  preferred_language?: "en-IN" | "kn-IN";
  telegram_chat_id?: string | null;
  phone_number?: string | null;
  roll_number?: string | null;
  default_hostel_id?: string | null;
  default_room_label?: string | null;
  created_at: string;
  updated_at: string;
}

export interface RoleAuditLog {
  id: string;
  actor_id: string | null;
  target_user_id: string;
  old_role: UserRole;
  new_role: UserRole;
  created_at: string;
}

export interface VerificationDocument {
  id: string;
  user_id: string;
  doc_type: VerificationDocType;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

export interface Hostel {
  id: string;
  name: string;
  building_code: string;
  address: string | null;
  is_active: boolean;
  delivery_open_time?: string;
  delivery_close_time?: string;
  max_slot_capacity?: number;
  created_at: string;
  updated_at: string;
}

export interface HostelStaffAssignment {
  user_id: string;
  hostel_id: string;
  assignment_role: "delivery_runner" | "caretaker";
  assigned_by: string | null;
  created_at: string;
}

export interface Parcel {
  id: string;
  student_id: string;
  recipient_email: string;
  hostel_id: string;
  room_label: string;
  tracking_number: string;
  carrier: string | null;
  status: ParcelStatus;
  runner_id: string | null;
  urgent_requested_at: string | null;
  self_pickup_requested_at?: string | null;
  consolidation_group_id?: string | null;
  photo_storage_path?: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  dispatched_at: string | null;
  delivered_at: string | null;
}

export interface DeliverySlot {
  id: string;
  parcel_id: string;
  student_id: string;
  hostel_id: string;
  starts_at: string;
  ends_at: string;
  status: SlotStatus;
  reminder_sent_at?: string | null;
  created_at: string;
}

export interface ParcelEvent {
  id: string;
  parcel_id: string;
  student_id: string;
  hostel_id: string;
  actor_id: string | null;
  event_type: ParcelEventType;
  created_at: string;
}

export interface AdminSystemHealth {
  active_hostels: number;
  approved_staff: number;
  open_parcels: number;
  urgent_open_parcels: number;
}
