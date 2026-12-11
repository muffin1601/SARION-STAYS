begin;

-- Supabase's default privileges can grant authenticated broad table rights.
-- Revoke first, then restore only the RLS-supported operations required by Module 1/2.
revoke all on table
  public.organisations, public.organisation_settings, public.profiles, public.memberships,
  public.properties, public.property_assignments, public.units, public.amenities,
  public.property_amenities, public.unit_amenities, public.property_images, public.unit_images,
  public.booking_platforms, public.channel_listings, public.channel_listing_inventory,
  public.user_preferences, public.audit_logs, public.ical_feeds, public.calendar_events,
  public.availability_blocks
from anon, authenticated;

grant usage on schema public to authenticated;
grant usage on type
  public.membership_role, public.membership_status, public.operational_status, public.integration_status,
  public.calendar_event_source, public.calendar_event_status, public.availability_block_status,
  public.ical_feed_status
to authenticated;

grant select,update on public.organisations, public.organisation_settings, public.profiles to authenticated;
grant select,insert,update,delete on public.memberships, public.property_assignments, public.amenities,
  public.property_amenities, public.unit_amenities, public.property_images, public.unit_images,
  public.channel_listing_inventory, public.user_preferences to authenticated;
grant select,insert,update on public.properties, public.units, public.channel_listings,
  public.ical_feeds, public.calendar_events, public.availability_blocks to authenticated;
grant select on public.booking_platforms, public.audit_logs to authenticated;
grant usage,select on sequence public.audit_logs_id_seq to authenticated;

commit;
