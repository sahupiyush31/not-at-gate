-- Grant server-side service_role read access to public tables used by
-- server components and API routes (e.g., caretaker runner lookup & PIN fetch).

grant select on table public.profiles to service_role;
grant select on table public.hostels to service_role;
grant select on table public.hostel_staff_assignments to service_role;
grant select on table public.parcels to service_role;
grant select on table public.delivery_slots to service_role;
grant select on table public.parcel_events to service_role;
