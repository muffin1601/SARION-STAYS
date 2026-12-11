import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root=resolve(process.cwd());
const schema=readFileSync(resolve(root,"prisma/schema.prisma"),"utf8");
const sql=readFileSync(resolve(root,"supabase/migrations/202610220001_module_1.sql"),"utf8");
const calendarSql=readFileSync(resolve(root,"supabase/migrations/202610230001_module_2_calendar.sql"),"utf8");

describe("Prisma baseline",()=>{
  it("maps every Module 1 application table",()=>{for(const table of ["organisations","organisation_settings","profiles","memberships","property_assignments","properties","units","amenities","property_amenities","unit_amenities","property_images","unit_images","booking_platforms","channel_listings","channel_listing_inventory","user_preferences","audit_logs"]){expect(schema).toContain(`@@map(\"${table}\")`)}});
  it("does not claim ownership of Supabase auth tables",()=>{expect(schema).not.toContain("@@schema(\"auth\")");expect(schema).not.toMatch(/model\s+User\s+\{/)});
  it("does not contain a table-creating Prisma migration",()=>{const entries=readdirSync(resolve(root,"prisma/migrations"));expect(entries.filter(name=>/^\d/.test(name))).toHaveLength(0)});
  it("models the composite channel-to-unit relationship",()=>{expect(schema).toContain("@relation(fields: [unitId, propertyId], references: [id, propertyId])")});
  it("models representable tenant and reverse-foreign-key indexes",()=>{for(const fragment of ["property_assignments_org_idx","units_org_idx","property_amenities_amenity_idx","unit_amenities_amenity_idx","property_images_property_order_idx","unit_images_unit_order_idx","channel_listings_org_idx","channel_listings_platform_idx","channel_listing_inventory_unit_idx"]){expect(schema).toContain(fragment)}});
  it("keeps unsupported PostgreSQL security objects in canonical SQL",()=>{for(const fragment of ["enable row level security","properties_search_idx","one_primary_property_image_idx","auth_user_profile","property_image_storage_read"]){expect(sql).toContain(fragment)}});
  it("requires write permissions for amenity, image, and channel mutations",()=>{for(const fragment of ["property_amenities_manage","unit_amenities_manage","property_images_manage","unit_images_manage","channel_listings_manage","channel_inventory_manage"]){expect(sql).toContain(fragment)}});
  it("enforces organisation consistency for duplicated tenant keys",()=>{for(const fragment of ["property_assignment_property_org","property_assignment_membership","unit_property_org","property_image_property_org","unit_image_unit_org","channel_listing_property_org"]){expect(sql).toContain(fragment)}});
  it("hardens security-definer functions and cross-tenant junction writes",()=>{for(const fragment of ["security definer set search_path=''","property_manager_membership","property_amenity_scope","unit_amenity_scope","channel_inventory_property","user_preference_property"]){expect(sql).toContain(fragment)}});
  it("prevents administrators from granting the owner role",()=>{expect(sql).toContain("role<>'owner' or member_role(organisation_id)='owner'")});
  it("validates preference and storage property access",()=>{expect(sql).toContain("default_property_id is null or can_access_property(default_property_id)");expect(sql).toContain("public.property_image_path_ids(name)")});
  it("uses explicit least-privilege application grants",()=>{for(const fragment of ["from anon","grant select,insert,update on public.properties","grant select on public.audit_logs","revoke execute on function public.has_permission"]){expect(sql).toContain(fragment)};expect(sql).not.toContain("grant select,insert on public.audit_logs")});
  it("maps Module 2 calendar models without replacing Module 1 ownership",()=>{for(const table of ["calendar_events","availability_blocks","ical_feeds"]){expect(schema).toContain(`@@map(\"${table}\")`)}for(const fragment of ["calendar_events_internal_unit_no_overlap","enable row level security","ical_feed_scope","calendar_event_scope","from anon"]){expect(calendarSql).toContain(fragment)}expect(calendarSql).not.toMatch(/\b(drop|truncate|reset)\b/i)});
});
