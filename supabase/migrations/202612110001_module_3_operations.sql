-- Module 3: guests, reservations, enquiries, payments, reminders, housekeeping.
-- Forward-only. Requires Module 1, Module 2 and the 202610240001 grant hardening.
-- Contains no destructive statements; apply once to an approved target.
begin;

create extension if not exists btree_gist;

create type public.reservation_status as enum ('tentative','confirmed','checked_in','checked_out','cancelled','no_show');
create type public.enquiry_status as enum ('new','contacted','quoted','converted','lost');
create type public.payment_kind as enum ('payment','refund');
create type public.payment_status as enum ('recorded','void');
create type public.reminder_status as enum ('open','done','dismissed');
create type public.housekeeping_status as enum ('pending','in_progress','completed','cancelled');
create type public.task_priority as enum ('low','normal','high','urgent');

-- Guests ---------------------------------------------------------------------
create table public.guests (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  full_name varchar(160) not null,
  email varchar(254),
  phone varchar(40),
  country varchar(80),
  city varchar(80),
  address text,
  id_type varchar(40),
  id_number varchar(80),
  date_of_birth date,
  notes text,
  is_vip boolean not null default false,
  marketing_opt_in boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint guests_name_present check (length(btrim(full_name)) >= 2)
);
create index guests_org_name_idx on public.guests(organisation_id, full_name);
create index guests_org_email_idx on public.guests(organisation_id, email);
create index guests_org_phone_idx on public.guests(organisation_id, phone);

-- Reservations ---------------------------------------------------------------
create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  unit_id uuid not null references public.units(id),
  guest_id uuid not null references public.guests(id),
  calendar_event_id uuid unique references public.calendar_events(id) on delete set null,
  reference varchar(20) not null,
  status public.reservation_status not null default 'confirmed',
  source varchar(40) not null default 'direct',
  external_reference varchar(120),
  check_in date not null,
  check_out date not null,
  adults smallint not null default 1,
  children smallint not null default 0,
  currency char(3) not null default 'INR',
  total_amount numeric(12,2) not null default 0,
  payment_due_on date,
  special_requests text,
  internal_notes text,
  checked_in_at timestamptz,
  checked_out_at timestamptz,
  cancelled_at timestamptz,
  cancellation_reason varchar(240),
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reservation_dates check (check_out > check_in),
  constraint reservation_guests check (adults >= 1 and children >= 0),
  constraint reservation_amount check (total_amount >= 0),
  constraint reservation_reference_org unique (organisation_id, reference),
  constraint reservation_property_org foreign key (property_id, organisation_id) references public.properties(id, organisation_id) on delete cascade,
  constraint reservation_unit_property foreign key (unit_id, property_id) references public.units(id, property_id)
);
create index reservations_property_dates_idx on public.reservations(property_id, check_in, check_out);
create index reservations_unit_dates_idx on public.reservations(unit_id, check_in, check_out);
create index reservations_org_status_idx on public.reservations(organisation_id, status);
create index reservations_guest_idx on public.reservations(guest_id);
alter table public.reservations add constraint reservations_unit_no_overlap exclude using gist (
  unit_id with =, daterange(check_in, check_out, '[)') with &&
) where (status in ('tentative','confirmed','checked_in'));

-- Enquiries ------------------------------------------------------------------
create table public.enquiries (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  property_id uuid references public.properties(id) on delete set null,
  unit_id uuid references public.units(id) on delete set null,
  guest_id uuid references public.guests(id) on delete set null,
  reservation_id uuid references public.reservations(id) on delete set null,
  name varchar(160) not null,
  email varchar(254),
  phone varchar(40),
  source varchar(40) not null default 'phone',
  status public.enquiry_status not null default 'new',
  check_in date,
  check_out date,
  adults smallint not null default 1,
  children smallint not null default 0,
  budget numeric(12,2),
  message text,
  notes text,
  assigned_to uuid references public.profiles(id) on delete set null,
  follow_up_on date,
  lost_reason varchar(240),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint enquiry_dates check (check_in is null or check_out is null or check_out > check_in),
  constraint enquiry_contact check (email is not null or phone is not null),
  constraint enquiry_budget check (budget is null or budget >= 0)
);
create index enquiries_org_status_idx on public.enquiries(organisation_id, status, created_at desc);
create index enquiries_property_idx on public.enquiries(property_id);
create index enquiries_follow_up_idx on public.enquiries(organisation_id, follow_up_on);

-- Payments -------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  reservation_id uuid not null references public.reservations(id) on delete cascade,
  kind public.payment_kind not null default 'payment',
  status public.payment_status not null default 'recorded',
  method varchar(30) not null default 'cash',
  amount numeric(12,2) not null,
  currency char(3) not null default 'INR',
  paid_on date not null default current_date,
  reference varchar(120),
  notes text,
  voided_at timestamptz,
  void_reason varchar(240),
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payment_amount check (amount > 0),
  constraint payment_property_org foreign key (property_id, organisation_id) references public.properties(id, organisation_id) on delete cascade
);
create index payments_reservation_idx on public.payments(reservation_id);
create index payments_org_paid_idx on public.payments(organisation_id, paid_on desc);
create index payments_property_paid_idx on public.payments(property_id, paid_on);

-- Reminders ------------------------------------------------------------------
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  property_id uuid references public.properties(id) on delete cascade,
  reservation_id uuid references public.reservations(id) on delete cascade,
  enquiry_id uuid references public.enquiries(id) on delete cascade,
  title varchar(200) not null,
  notes text,
  category varchar(40) not null default 'general',
  due_at timestamptz not null,
  status public.reminder_status not null default 'open',
  assigned_to uuid references public.profiles(id) on delete set null,
  auto_key varchar(80),
  completed_at timestamptz,
  completed_by uuid references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reminder_reservation_auto unique (reservation_id, auto_key),
  constraint reminder_enquiry_auto unique (enquiry_id, auto_key)
);
create index reminders_org_status_due_idx on public.reminders(organisation_id, status, due_at);
create index reminders_assignee_idx on public.reminders(assigned_to, status);

-- Housekeeping ---------------------------------------------------------------
create table public.housekeeping_tasks (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  unit_id uuid references public.units(id) on delete set null,
  reservation_id uuid references public.reservations(id) on delete set null,
  task_type varchar(40) not null default 'turnover',
  title varchar(200) not null,
  priority public.task_priority not null default 'normal',
  status public.housekeeping_status not null default 'pending',
  scheduled_on date not null,
  assigned_to uuid references public.profiles(id) on delete set null,
  notes text,
  completion_notes text,
  auto_key varchar(80),
  started_at timestamptz,
  completed_at timestamptz,
  completed_by uuid references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint housekeeping_reservation_auto unique (reservation_id, auto_key),
  constraint housekeeping_property_org foreign key (property_id, organisation_id) references public.properties(id, organisation_id) on delete cascade,
  constraint housekeeping_unit_property foreign key (unit_id, property_id) references public.units(id, property_id)
);
create index housekeeping_property_date_idx on public.housekeeping_tasks(property_id, scheduled_on, status);
create index housekeeping_org_date_idx on public.housekeeping_tasks(organisation_id, scheduled_on);
create index housekeeping_assignee_idx on public.housekeeping_tasks(assigned_to, status);

-- Updated-at triggers --------------------------------------------------------
create trigger guests_updated before update on public.guests for each row execute function public.set_updated_at();
create trigger reservations_updated before update on public.reservations for each row execute function public.set_updated_at();
create trigger enquiries_updated before update on public.enquiries for each row execute function public.set_updated_at();
create trigger payments_updated before update on public.payments for each row execute function public.set_updated_at();
create trigger reminders_updated before update on public.reminders for each row execute function public.set_updated_at();
create trigger housekeeping_tasks_updated before update on public.housekeeping_tasks for each row execute function public.set_updated_at();

-- Cross-tenant scope validation ---------------------------------------------
create or replace function public.validate_reservation_scope() returns trigger language plpgsql set search_path='' as $$
begin
  if not exists(select 1 from public.guests g where g.id=new.guest_id and g.organisation_id=new.organisation_id) then
    raise exception using errcode='23514', message='Guest does not belong to the reservation organisation';
  end if;
  if new.calendar_event_id is not null and not exists(select 1 from public.calendar_events e where e.id=new.calendar_event_id and e.organisation_id=new.organisation_id and e.property_id=new.property_id) then
    raise exception using errcode='23514', message='Calendar event does not belong to the reservation scope';
  end if;
  return new;
end $$;
create trigger reservation_scope before insert or update on public.reservations for each row execute function public.validate_reservation_scope();

create or replace function public.validate_enquiry_scope() returns trigger language plpgsql set search_path='' as $$
begin
  if new.property_id is not null and not exists(select 1 from public.properties p where p.id=new.property_id and p.organisation_id=new.organisation_id) then
    raise exception using errcode='23514', message='Property does not belong to the enquiry organisation';
  end if;
  if new.unit_id is not null and not exists(select 1 from public.units u where u.id=new.unit_id and u.organisation_id=new.organisation_id and (new.property_id is null or u.property_id=new.property_id)) then
    raise exception using errcode='23514', message='Unit does not belong to the enquiry scope';
  end if;
  if new.guest_id is not null and not exists(select 1 from public.guests g where g.id=new.guest_id and g.organisation_id=new.organisation_id) then
    raise exception using errcode='23514', message='Guest does not belong to the enquiry organisation';
  end if;
  if new.reservation_id is not null and not exists(select 1 from public.reservations r where r.id=new.reservation_id and r.organisation_id=new.organisation_id) then
    raise exception using errcode='23514', message='Reservation does not belong to the enquiry organisation';
  end if;
  return new;
end $$;
create trigger enquiry_scope before insert or update on public.enquiries for each row execute function public.validate_enquiry_scope();

create or replace function public.validate_payment_scope() returns trigger language plpgsql set search_path='' as $$
begin
  if not exists(select 1 from public.reservations r where r.id=new.reservation_id and r.organisation_id=new.organisation_id and r.property_id=new.property_id) then
    raise exception using errcode='23514', message='Payment does not belong to the reservation scope';
  end if;
  return new;
end $$;
create trigger payment_scope before insert or update on public.payments for each row execute function public.validate_payment_scope();

create or replace function public.validate_reminder_scope() returns trigger language plpgsql set search_path='' as $$
begin
  if new.property_id is not null and not exists(select 1 from public.properties p where p.id=new.property_id and p.organisation_id=new.organisation_id) then
    raise exception using errcode='23514', message='Property does not belong to the reminder organisation';
  end if;
  if new.reservation_id is not null and not exists(select 1 from public.reservations r where r.id=new.reservation_id and r.organisation_id=new.organisation_id) then
    raise exception using errcode='23514', message='Reservation does not belong to the reminder organisation';
  end if;
  if new.enquiry_id is not null and not exists(select 1 from public.enquiries q where q.id=new.enquiry_id and q.organisation_id=new.organisation_id) then
    raise exception using errcode='23514', message='Enquiry does not belong to the reminder organisation';
  end if;
  return new;
end $$;
create trigger reminder_scope before insert or update on public.reminders for each row execute function public.validate_reminder_scope();

create or replace function public.validate_housekeeping_scope() returns trigger language plpgsql set search_path='' as $$
begin
  if new.reservation_id is not null and not exists(select 1 from public.reservations r where r.id=new.reservation_id and r.organisation_id=new.organisation_id and r.property_id=new.property_id) then
    raise exception using errcode='23514', message='Reservation does not belong to the task scope';
  end if;
  return new;
end $$;
create trigger housekeeping_scope before insert or update on public.housekeeping_tasks for each row execute function public.validate_housekeeping_scope();

-- Row level security (Supabase Data API). The Prisma runtime enforces the same
-- rules in application repositories.
alter table public.guests enable row level security;
alter table public.reservations enable row level security;
alter table public.enquiries enable row level security;
alter table public.payments enable row level security;
alter table public.reminders enable row level security;
alter table public.housekeeping_tasks enable row level security;

create policy guests_select on public.guests for select to authenticated using(
  public.member_role(organisation_id) in('owner','administrator')
  or (public.member_role(organisation_id) in('property_manager','front_desk') and (
    created_by=auth.uid()
    or exists(select 1 from public.reservations r where r.guest_id=guests.id and public.can_access_property(r.property_id))
    or exists(select 1 from public.enquiries q where q.guest_id=guests.id and (q.property_id is null or public.can_access_property(q.property_id)))
  )));
create policy guests_manage on public.guests for insert to authenticated with check(public.member_role(organisation_id) in('owner','administrator','property_manager','front_desk'));
create policy guests_update on public.guests for update to authenticated
using(public.member_role(organisation_id) in('owner','administrator','property_manager','front_desk'))
with check(public.member_role(organisation_id) in('owner','administrator','property_manager','front_desk'));

create policy reservations_select on public.reservations for select to authenticated using(public.can_access_property(property_id) and public.member_role(organisation_id) in('owner','administrator','property_manager','front_desk'));
create policy reservations_manage on public.reservations for all to authenticated
using(public.can_access_property(property_id) and public.member_role(organisation_id) in('owner','administrator','property_manager','front_desk'))
with check(public.can_access_property(property_id) and public.member_role(organisation_id) in('owner','administrator','property_manager','front_desk'));

create policy enquiries_select on public.enquiries for select to authenticated using(public.member_role(organisation_id) in('owner','administrator','property_manager','front_desk') and (property_id is null or public.can_access_property(property_id)));
create policy enquiries_manage on public.enquiries for all to authenticated
using(public.member_role(organisation_id) in('owner','administrator','property_manager','front_desk') and (property_id is null or public.can_access_property(property_id)))
with check(public.member_role(organisation_id) in('owner','administrator','property_manager','front_desk') and (property_id is null or public.can_access_property(property_id)));

create policy payments_select on public.payments for select to authenticated using(public.can_access_property(property_id) and public.member_role(organisation_id) in('owner','administrator','property_manager','front_desk'));
create policy payments_manage on public.payments for all to authenticated
using(public.can_access_property(property_id) and public.member_role(organisation_id) in('owner','administrator','property_manager','front_desk'))
with check(public.can_access_property(property_id) and public.member_role(organisation_id) in('owner','administrator','property_manager','front_desk'));

create policy reminders_select on public.reminders for select to authenticated using(public.is_org_member(organisation_id) and (assigned_to=auth.uid() or property_id is null or public.can_access_property(property_id)));
create policy reminders_manage on public.reminders for all to authenticated
using(public.member_role(organisation_id) in('owner','administrator','property_manager','front_desk') and (property_id is null or public.can_access_property(property_id)))
with check(public.member_role(organisation_id) in('owner','administrator','property_manager','front_desk') and (property_id is null or public.can_access_property(property_id)));

create policy housekeeping_select on public.housekeeping_tasks for select to authenticated using(public.can_access_property(property_id));
create policy housekeeping_manage on public.housekeeping_tasks for all to authenticated
using(public.can_access_property(property_id) and public.member_role(organisation_id) in('owner','administrator','property_manager'))
with check(public.can_access_property(property_id) and public.member_role(organisation_id) in('owner','administrator','property_manager'));
create policy housekeeping_staff_update on public.housekeeping_tasks for update to authenticated
using(public.can_access_property(property_id) and public.member_role(organisation_id)='housekeeping' and (assigned_to is null or assigned_to=auth.uid()))
with check(public.can_access_property(property_id) and public.member_role(organisation_id)='housekeeping' and (assigned_to is null or assigned_to=auth.uid()));

-- Least-privilege grants: no hard deletes from the Data API.
revoke all on table public.guests, public.reservations, public.enquiries, public.payments, public.reminders, public.housekeeping_tasks from anon, authenticated;
grant select,insert,update on public.guests, public.reservations, public.enquiries, public.payments, public.reminders, public.housekeeping_tasks to authenticated;
grant usage on type public.reservation_status, public.enquiry_status, public.payment_kind, public.payment_status,
  public.reminder_status, public.housekeeping_status, public.task_priority to authenticated;

commit;
