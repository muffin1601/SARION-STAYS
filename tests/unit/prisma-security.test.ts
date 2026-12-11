import { describe, expect, it } from "vitest";
import { roleHasPermission } from "@/lib/auth/access-policy";

describe("Prisma repository role policy",()=>{
  it("allows owners and administrators to manage protected areas",()=>{expect(roleHasPermission("OWNER","settings.write")).toBe(true);expect(roleHasPermission("ADMINISTRATOR","staff.manage")).toBe(true)});
  it("limits property managers to property operations",()=>{expect(roleHasPermission("PROPERTY_MANAGER","properties.write")).toBe(true);expect(roleHasPermission("PROPERTY_MANAGER","settings.write")).toBe(false);expect(roleHasPermission("PROPERTY_MANAGER","staff.manage")).toBe(false)});
  it("prevents housekeeping and front desk roles from privileged writes",()=>{for(const role of ["HOUSEKEEPING","FRONT_DESK"]as const){expect(roleHasPermission(role,"properties.read")).toBe(true);expect(roleHasPermission(role,"properties.write")).toBe(false);expect(roleHasPermission(role,"settings.write")).toBe(false)}});
});
