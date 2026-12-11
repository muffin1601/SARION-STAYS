begin;

create extension if not exists pgcrypto;

create type public.membership_role as enum ('owner','administrator','property_manager','front_desk','housekeeping');
create type public.membership_status as enum ('invited','active','suspended');
create type public.operational_status as enum ('draft','active','inactive','archived');
create type public.integration_status as enum ('not_connected','pending','connected','error','disabled');

create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.organisation_settings (
  organisation_id uuid primary key references public.organisations(id) on delete cascade,
  business_name text not null default 'Sarion Stays', logo_path text, contact_email text, contact_phone text,
  address jsonb not null default '{}'::jsonb, timezone text not null default 'Asia/Kolkata',
  currency char(3) not null default 'INR', date_format text not null default 'dd/MM/yyyy', time_format text not null default '12h' check(time_format in('12h','24h')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text, full_name text, phone text, avatar_path text, notification_preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.memberships (
  id uuid primary key default gen_random_uuid(), organisation_id uuid not null references public.organisations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade, role public.membership_role not null,
  status public.membership_status not null default 'invited', invited_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(organisation_id,user_id)
);
create index memberships_user_status_idx on public.memberships(user_id,status);
create index memberships_invited_by_idx on public.memberships(invited_by) where invited_by is not null;

create table public.properties (
  id uuid primary key default gen_random_uuid(), organisation_id uuid not null references public.organisations(id) on delete cascade,
  name text not null check(char_length(name) between 2 and 120), code varchar(24) not null, property_type text not null,
  short_description varchar(240), description text, status public.operational_status not null default 'draft',
  country text not null, state text not null, city text not null, locality text, address text not null, postal_code text not null,
  latitude numeric(9,6) check(latitude between -90 and 90), longitude numeric(9,6) check(longitude between -180 and 180),
  default_check_in time not null default '14:00', default_check_out time not null default '11:00', timezone text not null default 'Asia/Kolkata', currency char(3) not null default 'INR',
  contact_phone text, contact_email text, manager_id uuid references public.profiles(id) on delete set null, archived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(organisation_id,code), unique(id,organisation_id),
  constraint property_manager_membership foreign key(organisation_id,manager_id) references public.memberships(organisation_id,user_id)
);
create index properties_org_status_created_idx on public.properties(organisation_id,status,created_at desc);
create index properties_manager_idx on public.properties(manager_id) where manager_id is not null;
create index properties_search_idx on public.properties using gin(to_tsvector('simple',coalesce(name,'')||' '||coalesce(code,'')||' '||coalesce(city,'')));
create table public.property_assignments (
  id uuid primary key default gen_random_uuid(), organisation_id uuid not null references public.organisations(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade, user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(), unique(property_id,user_id),
  constraint property_assignment_property_org foreign key(property_id,organisation_id) references public.properties(id,organisation_id) on delete cascade,
  constraint property_assignment_membership foreign key(organisation_id,user_id) references public.memberships(organisation_id,user_id) on delete cascade
);
create index property_assignments_user_idx on public.property_assignments(user_id,property_id);
create index property_assignments_org_idx on public.property_assignments(organisation_id);

create table public.units (
  id uuid primary key default gen_random_uuid(), organisation_id uuid not null references public.organisations(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade, name text not null, code varchar(24) not null, unit_type text not null,
  max_occupancy smallint not null check(max_occupancy>0), adults_capacity smallint not null check(adults_capacity>0 and adults_capacity<=max_occupancy),
  children_capacity smallint not null default 0 check(children_capacity>=0 and children_capacity<=max_occupancy), beds smallint not null default 0 check(beds>=0),
  bed_configuration text, bathrooms numeric(4,1) not null default 1 check(bathrooms>=0), notes text, status public.operational_status not null default 'active', archived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(property_id,code), unique(id,property_id), unique(id,organisation_id),
  constraint unit_property_org foreign key(property_id,organisation_id) references public.properties(id,organisation_id) on delete cascade
);
create index units_property_status_idx on public.units(property_id,status);
create index units_org_idx on public.units(organisation_id);

create table public.amenities (
  id uuid primary key default gen_random_uuid(), organisation_id uuid references public.organisations(id) on delete cascade,
  slug text not null, name text not null, category text not null default 'general', is_system boolean not null default false,
  created_at timestamptz not null default now(), unique(organisation_id,slug)
);
create unique index system_amenities_slug_idx on public.amenities(slug) where organisation_id is null;
create table public.property_amenities (property_id uuid references public.properties(id) on delete cascade, amenity_id uuid references public.amenities(id) on delete cascade, primary key(property_id,amenity_id));
create table public.unit_amenities (unit_id uuid references public.units(id) on delete cascade, amenity_id uuid references public.amenities(id) on delete cascade, primary key(unit_id,amenity_id));
create index property_amenities_amenity_idx on public.property_amenities(amenity_id);
create index unit_amenities_amenity_idx on public.unit_amenities(amenity_id);

create table public.property_images (
  id uuid primary key default gen_random_uuid(), organisation_id uuid not null references public.organisations(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade, storage_path text not null unique, alt_text text,
  mime_type text not null check(mime_type in('image/jpeg','image/png','image/webp')), byte_size integer not null check(byte_size between 1 and 10485760),
  sort_order integer not null default 0, is_primary boolean not null default false, created_at timestamptz not null default now(),
  constraint property_image_property_org foreign key(property_id,organisation_id) references public.properties(id,organisation_id) on delete cascade
);
create unique index one_primary_property_image_idx on public.property_images(property_id) where is_primary;
create index property_images_property_order_idx on public.property_images(property_id,sort_order);
create index property_images_org_idx on public.property_images(organisation_id);
create table public.unit_images (
  id uuid primary key default gen_random_uuid(), organisation_id uuid not null references public.organisations(id) on delete cascade,
  unit_id uuid not null references public.units(id) on delete cascade, storage_path text not null unique, alt_text text,
  mime_type text not null check(mime_type in('image/jpeg','image/png','image/webp')), byte_size integer not null check(byte_size between 1 and 10485760),
  sort_order integer not null default 0, is_primary boolean not null default false, created_at timestamptz not null default now(),
  constraint unit_image_unit_org foreign key(unit_id,organisation_id) references public.units(id,organisation_id) on delete cascade
);
create unique index one_primary_unit_image_idx on public.unit_images(unit_id) where is_primary;
create index unit_images_unit_order_idx on public.unit_images(unit_id,sort_order);
create index unit_images_org_idx on public.unit_images(organisation_id);

create table public.booking_platforms (
  id uuid primary key default gen_random_uuid(), slug text not null unique, name text not null, is_active boolean not null default true,
  is_system boolean not null default true, sort_order smallint not null default 0, created_at timestamptz not null default now()
);
insert into public.booking_platforms(slug,name,sort_order) values ('airbnb','Airbnb',10),('booking-com','Booking.com',20),('agoda','Agoda',30),('direct','Direct booking',40),('other','Other',50);
create table public.channel_listings (
  id uuid primary key default gen_random_uuid(), organisation_id uuid not null references public.organisations(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade, unit_id uuid,
  platform_id uuid not null references public.booking_platforms(id), external_listing_id text not null, external_listing_name text not null,
  listing_url text, status public.operational_status not null default 'active', ical_import_url text, ical_export_metadata jsonb,
  integration_method text not null default 'manual', integration_status public.integration_status not null default 'not_connected', last_successful_sync_at timestamptz,
  mapping_notes text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint channel_unit_belongs_property foreign key(unit_id,property_id) references public.units(id,property_id),
  constraint channel_listing_property_org foreign key(property_id,organisation_id) references public.properties(id,organisation_id) on delete cascade
);
create unique index unique_active_external_listing_idx on public.channel_listings(platform_id,external_listing_id) where status='active';
create index channel_listings_property_idx on public.channel_listings(property_id,status);
create index channel_listings_unit_idx on public.channel_listings(unit_id) where unit_id is not null;
create index channel_listings_org_idx on public.channel_listings(organisation_id);
create index channel_listings_platform_idx on public.channel_listings(platform_id);
create table public.channel_listing_inventory (
  channel_listing_id uuid references public.channel_listings(id) on delete cascade, unit_id uuid references public.units(id) on delete cascade,
  inventory_count smallint not null default 1 check(inventory_count>0), primary key(channel_listing_id,unit_id)
);
create index channel_listing_inventory_unit_idx on public.channel_listing_inventory(unit_id);

create table public.user_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade, default_property_id uuid references public.properties(id) on delete set null,
  table_page_size smallint not null default 24 check(table_page_size between 10 and 100), display_preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index user_preferences_default_property_idx on public.user_preferences(default_property_id) where default_property_id is not null;
create table public.audit_logs (
  id bigint generated always as identity primary key, organisation_id uuid not null references public.organisations(id) on delete restrict,
  actor_id uuid references public.profiles(id) on delete set null default auth.uid(), action text not null, entity_type text not null, entity_id uuid,
  metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index audit_logs_org_created_idx on public.audit_logs(organisation_id,created_at desc);
create index audit_logs_actor_idx on public.audit_logs(actor_id) where actor_id is not null;

create or replace function public.set_updated_at() returns trigger language plpgsql set search_path='' as $$ begin new.updated_at=now();return new;end $$;
create trigger organisations_updated before update on public.organisations for each row execute function public.set_updated_at();
create trigger organisation_settings_updated before update on public.organisation_settings for each row execute function public.set_updated_at();
create trigger profiles_updated before update on public.profiles for each row execute function public.set_updated_at();
create trigger memberships_updated before update on public.memberships for each row execute function public.set_updated_at();
create trigger properties_updated before update on public.properties for each row execute function public.set_updated_at();
create trigger units_updated before update on public.units for each row execute function public.set_updated_at();
create trigger channel_listings_updated before update on public.channel_listings for each row execute function public.set_updated_at();
create trigger preferences_updated before update on public.user_preferences for each row execute function public.set_updated_at();

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path='' as $$ begin insert into public.profiles(id,email,full_name) values(new.id,new.email,new.raw_user_meta_data->>'full_name') on conflict(id) do nothing;return new;end $$;
create trigger auth_user_profile after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.is_org_member(org_id uuid) returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.memberships where organisation_id=org_id and user_id=auth.uid() and status='active') $$;
create or replace function public.member_role(org_id uuid) returns public.membership_role language sql stable security definer set search_path='' as $$ select role from public.memberships where organisation_id=org_id and user_id=auth.uid() and status='active' limit 1 $$;
create or replace function public.has_permission(requested_permission text,requested_organisation_id uuid) returns boolean language sql stable security definer set search_path='' as $$
  select case
    when public.member_role(requested_organisation_id)='owner' then true
    when public.member_role(requested_organisation_id)='administrator' then requested_permission not in('organisation.transfer')
    when public.member_role(requested_organisation_id)='property_manager' then requested_permission in('properties.read','properties.write','units.write','channels.write')
    when public.member_role(requested_organisation_id)='front_desk' then requested_permission in('properties.read')
    when public.member_role(requested_organisation_id)='housekeeping' then requested_permission in('properties.read')
    else false end $$;
create or replace function public.can_access_property(property uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.properties p join public.memberships m on m.organisation_id=p.organisation_id and m.user_id=auth.uid() and m.status='active' where p.id=property and (m.role in('owner','administrator') or exists(select 1 from public.property_assignments a where a.property_id=p.id and a.user_id=auth.uid()))) $$;
create or replace function public.set_primary_property_image(target_image_id uuid,target_property_id uuid) returns void language plpgsql security invoker set search_path='' as $$
begin
  update public.property_images set is_primary=false where property_id=target_property_id and is_primary=true;
  update public.property_images set is_primary=true where id=target_image_id and property_id=target_property_id;
  if not found then raise exception 'Image not found'; end if;
end $$;

create or replace function public.validate_property_amenity_scope() returns trigger language plpgsql set search_path='' as $$
begin
  if not exists(select 1 from public.properties p join public.amenities a on a.id=new.amenity_id where p.id=new.property_id and (a.organisation_id is null or a.organisation_id=p.organisation_id)) then raise exception using errcode='23514',message='Amenity does not belong to the property organisation';end if;return new;
end $$;
create trigger property_amenity_scope before insert or update on public.property_amenities for each row execute function public.validate_property_amenity_scope();
create or replace function public.validate_unit_amenity_scope() returns trigger language plpgsql set search_path='' as $$
begin
  if not exists(select 1 from public.units u join public.amenities a on a.id=new.amenity_id where u.id=new.unit_id and (a.organisation_id is null or a.organisation_id=u.organisation_id)) then raise exception using errcode='23514',message='Amenity does not belong to the unit organisation';end if;return new;
end $$;
create trigger unit_amenity_scope before insert or update on public.unit_amenities for each row execute function public.validate_unit_amenity_scope();
create or replace function public.validate_channel_inventory_property() returns trigger language plpgsql set search_path='' as $$
begin
  if not exists(select 1 from public.channel_listings c join public.units u on u.id=new.unit_id where c.id=new.channel_listing_id and c.property_id=u.property_id) then raise exception using errcode='23514',message='Inventory unit does not belong to the channel listing property';end if;return new;
end $$;
create trigger channel_inventory_property before insert or update on public.channel_listing_inventory for each row execute function public.validate_channel_inventory_property();
create or replace function public.validate_user_preference_property() returns trigger language plpgsql set search_path='' as $$
begin
  if new.default_property_id is not null and not exists(
    select 1 from public.properties p
    join public.memberships m on m.organisation_id=p.organisation_id and m.user_id=new.user_id and m.status='active'
    where p.id=new.default_property_id and (m.role in('owner','administrator') or exists(select 1 from public.property_assignments a where a.property_id=p.id and a.user_id=new.user_id))
  ) then raise exception using errcode='23514',message='Default property is not accessible to the user';end if;return new;
end $$;
create trigger user_preference_property before insert or update on public.user_preferences for each row execute function public.validate_user_preference_property();
create or replace function public.property_image_path_ids(object_name text) returns uuid[] language plpgsql stable security invoker set search_path='' as $$
declare folders text[];
begin
  folders:=storage.foldername(object_name);if coalesce(array_length(folders,1),0)<2 then return null;end if;return array[folders[1]::uuid,folders[2]::uuid];
exception when invalid_text_representation then return null;
end $$;

alter table public.organisations enable row level security;alter table public.organisation_settings enable row level security;alter table public.profiles enable row level security;alter table public.memberships enable row level security;alter table public.properties enable row level security;alter table public.property_assignments enable row level security;alter table public.units enable row level security;alter table public.amenities enable row level security;alter table public.property_amenities enable row level security;alter table public.unit_amenities enable row level security;alter table public.property_images enable row level security;alter table public.unit_images enable row level security;alter table public.booking_platforms enable row level security;alter table public.channel_listings enable row level security;alter table public.channel_listing_inventory enable row level security;alter table public.user_preferences enable row level security;alter table public.audit_logs enable row level security;

create policy organisations_select on public.organisations for select using(is_org_member(id));
create policy organisations_update on public.organisations for update using(member_role(id)='owner') with check(member_role(id)='owner');
create policy organisation_settings_select on public.organisation_settings for select using(is_org_member(organisation_id));
create policy organisation_settings_update on public.organisation_settings for update using(has_permission('settings.write',organisation_id)) with check(has_permission('settings.write',organisation_id));
create policy profiles_select on public.profiles for select using(id=auth.uid() or exists(select 1 from memberships mine join memberships theirs on theirs.organisation_id=mine.organisation_id where mine.user_id=auth.uid() and mine.status='active' and theirs.user_id=profiles.id));
create policy profiles_update_self on public.profiles for update using(id=auth.uid()) with check(id=auth.uid());
create policy memberships_select on public.memberships for select using(is_org_member(organisation_id));
create policy memberships_manage on public.memberships for all
using(has_permission('staff.manage',organisation_id) and (role<>'owner' or member_role(organisation_id)='owner'))
with check(has_permission('staff.manage',organisation_id) and (role<>'owner' or member_role(organisation_id)='owner'));
create policy properties_select on public.properties for select using(can_access_property(id));
create policy properties_insert on public.properties for insert with check(member_role(organisation_id) in('owner','administrator'));
create policy properties_update on public.properties for update using(can_access_property(id) and has_permission('properties.write',organisation_id)) with check(can_access_property(id) and has_permission('properties.write',organisation_id));
create policy assignments_select on public.property_assignments for select using(is_org_member(organisation_id));
create policy assignments_manage on public.property_assignments for all using(has_permission('staff.manage',organisation_id)) with check(has_permission('staff.manage',organisation_id));
create policy units_select on public.units for select using(can_access_property(property_id));
create policy units_manage on public.units for all using(can_access_property(property_id) and has_permission('units.write',organisation_id)) with check(can_access_property(property_id) and has_permission('units.write',organisation_id));
create policy amenities_read on public.amenities for select using(organisation_id is null or is_org_member(organisation_id));
create policy amenities_manage on public.amenities for all using(organisation_id is not null and member_role(organisation_id) in('owner','administrator')) with check(organisation_id is not null and member_role(organisation_id) in('owner','administrator'));
create policy property_amenities_select on public.property_amenities for select using(can_access_property(property_id));
create policy property_amenities_manage on public.property_amenities for all using(can_access_property(property_id) and exists(select 1 from properties p where p.id=property_id and has_permission('properties.write',p.organisation_id))) with check(can_access_property(property_id) and exists(select 1 from properties p where p.id=property_id and has_permission('properties.write',p.organisation_id)));
create policy unit_amenities_select on public.unit_amenities for select using(exists(select 1 from units u where u.id=unit_id and can_access_property(u.property_id)));
create policy unit_amenities_manage on public.unit_amenities for all using(exists(select 1 from units u where u.id=unit_id and can_access_property(u.property_id) and has_permission('units.write',u.organisation_id))) with check(exists(select 1 from units u where u.id=unit_id and can_access_property(u.property_id) and has_permission('units.write',u.organisation_id)));
create policy property_images_select on public.property_images for select using(can_access_property(property_id));
create policy property_images_manage on public.property_images for all using(can_access_property(property_id) and has_permission('properties.write',organisation_id)) with check(can_access_property(property_id) and has_permission('properties.write',organisation_id));
create policy unit_images_select on public.unit_images for select using(exists(select 1 from units u where u.id=unit_id and can_access_property(u.property_id)));
create policy unit_images_manage on public.unit_images for all using(exists(select 1 from units u where u.id=unit_id and can_access_property(u.property_id) and has_permission('units.write',u.organisation_id))) with check(exists(select 1 from units u where u.id=unit_id and can_access_property(u.property_id) and has_permission('units.write',u.organisation_id)));
create policy platforms_read on public.booking_platforms for select to authenticated using(true);
create policy channel_listings_select on public.channel_listings for select using(can_access_property(property_id));
create policy channel_listings_manage on public.channel_listings for all using(can_access_property(property_id) and has_permission('channels.write',organisation_id)) with check(can_access_property(property_id) and has_permission('channels.write',organisation_id));
create policy channel_inventory_select on public.channel_listing_inventory for select using(exists(select 1 from channel_listings c where c.id=channel_listing_id and can_access_property(c.property_id)));
create policy channel_inventory_manage on public.channel_listing_inventory for all using(exists(select 1 from channel_listings c where c.id=channel_listing_id and can_access_property(c.property_id) and has_permission('channels.write',c.organisation_id))) with check(exists(select 1 from channel_listings c where c.id=channel_listing_id and can_access_property(c.property_id) and has_permission('channels.write',c.organisation_id)));
create policy preferences_self on public.user_preferences for all using(user_id=auth.uid()) with check(user_id=auth.uid() and (default_property_id is null or can_access_property(default_property_id)));
create policy audit_read on public.audit_logs for select using(member_role(organisation_id) in('owner','administrator'));
create policy audit_insert on public.audit_logs for insert with check(is_org_member(organisation_id) and actor_id=auth.uid());

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('property-images','property-images',false,10485760,array['image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
create policy property_image_storage_read on storage.objects for select to authenticated using(bucket_id='property-images' and public.is_org_member((public.property_image_path_ids(name))[1]) and public.can_access_property((public.property_image_path_ids(name))[2]));
create policy property_image_storage_insert on storage.objects for insert to authenticated with check(bucket_id='property-images' and public.has_permission('properties.write',(public.property_image_path_ids(name))[1]) and public.can_access_property((public.property_image_path_ids(name))[2]));
create policy property_image_storage_update on storage.objects for update to authenticated using(bucket_id='property-images' and public.has_permission('properties.write',(public.property_image_path_ids(name))[1]) and public.can_access_property((public.property_image_path_ids(name))[2])) with check(bucket_id='property-images' and public.has_permission('properties.write',(public.property_image_path_ids(name))[1]) and public.can_access_property((public.property_image_path_ids(name))[2]));
create policy property_image_storage_delete on storage.objects for delete to authenticated using(bucket_id='property-images' and public.has_permission('properties.write',(public.property_image_path_ids(name))[1]) and public.can_access_property((public.property_image_path_ids(name))[2]));

revoke create on schema public from public, anon, authenticated;
revoke all on table
  public.organisations, public.organisation_settings, public.profiles, public.memberships,
  public.properties, public.property_assignments, public.units, public.amenities,
  public.property_amenities, public.unit_amenities, public.property_images, public.unit_images,
  public.booking_platforms, public.channel_listings, public.channel_listing_inventory,
  public.user_preferences, public.audit_logs
from anon;

grant usage on schema public to authenticated;
grant usage on type public.membership_role, public.membership_status, public.operational_status, public.integration_status to authenticated;
grant select,update on public.organisations, public.organisation_settings, public.profiles to authenticated;
grant select,insert,update,delete on public.memberships, public.property_assignments, public.amenities,
  public.property_amenities, public.unit_amenities, public.property_images, public.unit_images,
  public.channel_listing_inventory, public.user_preferences to authenticated;
grant select,insert,update on public.properties, public.units, public.channel_listings to authenticated;
grant select on public.booking_platforms to authenticated;
grant select on public.audit_logs to authenticated;
grant usage,select on sequence public.audit_logs_id_seq to authenticated;

revoke execute on function public.handle_new_user() from public;
revoke execute on function public.is_org_member(uuid) from public;
revoke execute on function public.member_role(uuid) from public;
revoke execute on function public.has_permission(text,uuid) from public;
revoke execute on function public.can_access_property(uuid) from public;
revoke execute on function public.set_primary_property_image(uuid,uuid) from public;
revoke execute on function public.set_updated_at() from public;
revoke execute on function public.validate_property_amenity_scope() from public;
revoke execute on function public.validate_unit_amenity_scope() from public;
revoke execute on function public.validate_channel_inventory_property() from public;
revoke execute on function public.validate_user_preference_property() from public;
revoke execute on function public.property_image_path_ids(text) from public;
grant execute on function public.is_org_member(uuid), public.member_role(uuid),
  public.has_permission(text,uuid), public.can_access_property(uuid),
  public.set_primary_property_image(uuid,uuid), public.property_image_path_ids(text)
to authenticated;

commit;
