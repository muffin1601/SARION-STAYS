-- Day-use (hourly) stays and recorded arrival/departure times.
--
-- A day-use stay starts and ends on the same date: its [check_in, check_out) range is empty, so it never
-- overlaps another stay in reservations_unit_no_overlap and never blocks a night. It has no calendar event
-- (calendar_events require at least one night) and is therefore not exported to portals.
-- Forward-only and additive: existing rows become 'overnight' and keep satisfying the new date rule.

alter table public.reservations
  add column stay_type varchar(10) not null default 'overnight',
  add column arrival_time time,
  add column departure_time time;

alter table public.reservations
  add constraint reservation_stay_type check (stay_type in ('overnight', 'day_use'));

alter table public.reservations drop constraint reservation_dates;
alter table public.reservations
  add constraint reservation_dates check (
    (stay_type = 'overnight' and check_out > check_in)
    or (stay_type = 'day_use' and check_out = check_in)
  );

-- Day-use stays may not end before they start.
alter table public.reservations
  add constraint reservation_day_use_times check (
    stay_type <> 'day_use' or arrival_time is null or departure_time is null or departure_time > arrival_time
  );

create index reservations_day_use_idx on public.reservations(unit_id, check_in) where stay_type = 'day_use';
