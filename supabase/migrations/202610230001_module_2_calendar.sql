begin;

create extension if not exists btree_gist;

create type public.calendar_event_source as enum ('internal','external');
create type public.calendar_event_status as enum ('confirmed','tentative','cancelled');
create type public.availability_block_status as enum ('active','cancelled');
create type public.ical_feed_status as enum ('idle','running','success','error','disabled');

create table public.ical_feeds (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  unit_id uuid references public.units(id) on delete set null,
  channel_listing_id uuid references public.channel_listings(id) on delete set null,
  provider_name varchar(120) not null,
  feed_url text not null,
  enabled boolean not null default true,
  sync_status public.ical_feed_status not null default 'idle',
  last_attempted_at timestamptz,
  last_successful_at timestamptz,
  last_error varchar(500),
  next_eligible_sync_at timestamptz,
  export_token_hash varchar(64) unique,
  export_token_created_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ical_feed_property_org foreign key(property_id,organisation_id) references public.properties(id,organisation_id) on delete cascade,
  constraint ical_feed_unit_property foreign key(unit_id,property_id) references public.units(id,property_id)
);
create index ical_feeds_property_enabled_idx on public.ical_feeds(property_id,enabled);
create index ical_feeds_org_status_idx on public.ical_feeds(organisation_id,sync_status);

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  unit_id uuid references public.units(id) on delete set null,
  ical_feed_id uuid references public.ical_feeds(id) on delete set null,
  source public.calendar_event_source not null default 'internal',
  status public.calendar_event_status not null default 'confirmed',
  external_uid text,
  summary varchar(240),
  starts_on date not null,
  ends_on date not null,
  source_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint calendar_event_dates check(ends_on > starts_on),
  constraint calendar_event_property_org foreign key(property_id,organisation_id) references public.properties(id,organisation_id) on delete cascade,
  constraint calendar_event_unit_property foreign key(unit_id,property_id) references public.units(id,property_id),
  constraint calendar_event_feed_uid unique(ical_feed_id,external_uid)
);
create index calendar_events_property_dates_idx on public.calendar_events(property_id,starts_on,ends_on);
create index calendar_events_unit_dates_idx on public.calendar_events(unit_id,starts_on,ends_on);
create index calendar_events_org_status_idx on public.calendar_events(organisation_id,status);
alter table public.calendar_events add constraint calendar_events_internal_unit_no_overlap exclude using gist (
  unit_id with =, daterange(starts_on,ends_on,'[)') with &&
) where (unit_id is not null and source='internal' and status in('confirmed','tentative'));

create table public.availability_blocks (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  unit_id uuid references public.units(id) on delete set null,
  category varchar(40) not null default 'maintenance',
  reason varchar(240) not null,
  notes text,
  starts_on date not null,
  ends_on date not null,
  status public.availability_block_status not null default 'active',
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint availability_block_dates check(ends_on > starts_on),
  constraint availability_block_property_org foreign key(property_id,organisation_id) references public.properties(id,organisation_id) on delete cascade,
  constraint availability_block_unit_property foreign key(unit_id,property_id) references public.units(id,property_id)
);
create index availability_blocks_property_dates_idx on public.availability_blocks(property_id,starts_on,ends_on);
create index availability_blocks_unit_dates_idx on public.availability_blocks(unit_id,starts_on,ends_on);
create index availability_blocks_org_status_idx on public.availability_blocks(organisation_id,status);

create trigger ical_feeds_updated before update on public.ical_feeds for each row execute function public.set_updated_at();
create trigger calendar_events_updated before update on public.calendar_events for each row execute function public.set_updated_at();
create trigger availability_blocks_updated before update on public.availability_blocks for each row execute function public.set_updated_at();

create or replace function public.validate_ical_feed_scope() returns trigger language plpgsql set search_path='' as $$
begin
  if new.channel_listing_id is not null and not exists(select 1 from public.channel_listings c where c.id=new.channel_listing_id and c.organisation_id=new.organisation_id and c.property_id=new.property_id and (new.unit_id is null or c.unit_id is null or c.unit_id=new.unit_id)) then
    raise exception using errcode='23514',message='Channel listing does not belong to the feed scope';
  end if;
  return new;
end $$;
create trigger ical_feed_scope before insert or update on public.ical_feeds for each row execute function public.validate_ical_feed_scope();

create or replace function public.validate_calendar_event_scope() returns trigger language plpgsql set search_path='' as $$
begin
  if new.ical_feed_id is not null and not exists(select 1 from public.ical_feeds f where f.id=new.ical_feed_id and f.organisation_id=new.organisation_id and f.property_id=new.property_id and (f.unit_id is null or new.unit_id is null or f.unit_id=new.unit_id)) then
    raise exception using errcode='23514',message='Calendar event does not belong to the feed scope';
  end if;
  return new;
end $$;
create trigger calendar_event_scope before insert or update on public.calendar_events for each row execute function public.validate_calendar_event_scope();

alter table public.ical_feeds enable row level security;
alter table public.calendar_events enable row level security;
alter table public.availability_blocks enable row level security;

create policy ical_feeds_select on public.ical_feeds for select to authenticated using(public.can_access_property(property_id));
create policy ical_feeds_manage on public.ical_feeds for all to authenticated
using(public.can_access_property(property_id) and public.member_role(organisation_id) in('owner','administrator','property_manager'))
with check(public.can_access_property(property_id) and public.member_role(organisation_id) in('owner','administrator','property_manager'));
create policy calendar_events_select on public.calendar_events for select to authenticated using(public.can_access_property(property_id));
create policy calendar_events_manage on public.calendar_events for all to authenticated
using(public.can_access_property(property_id) and public.member_role(organisation_id) in('owner','administrator','property_manager'))
with check(public.can_access_property(property_id) and public.member_role(organisation_id) in('owner','administrator','property_manager'));
create policy availability_blocks_select on public.availability_blocks for select to authenticated using(public.can_access_property(property_id));
create policy availability_blocks_manage on public.availability_blocks for all to authenticated
using(public.can_access_property(property_id) and public.member_role(organisation_id) in('owner','administrator','property_manager'))
with check(public.can_access_property(property_id) and public.member_role(organisation_id) in('owner','administrator','property_manager'));

revoke all on table public.ical_feeds, public.calendar_events, public.availability_blocks from anon;
grant select,insert,update on public.ical_feeds, public.calendar_events, public.availability_blocks to authenticated;
grant usage on type public.calendar_event_source, public.calendar_event_status, public.availability_block_status, public.ical_feed_status to authenticated;

commit;
