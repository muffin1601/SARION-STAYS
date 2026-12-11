-- Run once in Supabase SQL Editor after creating the owner in Authentication > Users.
-- Replace the UUID and email before execution. Never expose this as a public endpoint.
begin;
do $$
declare owner_user_id uuid := '00000000-0000-0000-0000-000000000000';
declare owner_email text := 'owner@example.com';
declare org_id uuid;
begin
  if owner_user_id='00000000-0000-0000-0000-000000000000' then raise exception 'Replace owner_user_id before running'; end if;
  insert into public.profiles(id,email,full_name) values(owner_user_id,owner_email,'Sarion Stays Owner') on conflict(id) do update set email=excluded.email;
  insert into public.organisations(name,slug) values('Sarion Stays','sarion-stays') returning id into org_id;
  insert into public.organisation_settings(organisation_id,business_name) values(org_id,'Sarion Stays');
  insert into public.memberships(organisation_id,user_id,role,status) values(org_id,owner_user_id,'owner','active');
end $$;
commit;
