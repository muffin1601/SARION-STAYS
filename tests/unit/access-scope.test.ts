import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only",()=>({}));
vi.mock("@/lib/auth",()=>({getViewer:vi.fn()}));
vi.mock("@/lib/prisma/client",()=>({getPrisma:vi.fn()}));

import { getViewer } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma/client";
import { requireAccess } from "@/lib/auth/access";

const viewer=vi.mocked(getViewer);const prismaFactory=vi.mocked(getPrisma);
const prisma={property:{findUnique:vi.fn()},membership:{findFirst:vi.fn(),findMany:vi.fn().mockResolvedValue([])},propertyAssignment:{findUnique:vi.fn()}};

describe("tenant and property access",()=>{
  beforeEach(()=>{vi.clearAllMocks();viewer.mockResolvedValue({id:"user-a"} as never);prismaFactory.mockReturnValue(prisma as never)});
  it("rejects access when the viewer has no membership in the property's organisation",async()=>{prisma.property.findUnique.mockResolvedValue({organisationId:"org-b"});prisma.membership.findFirst.mockResolvedValue(null);await expect(requireAccess({permission:"properties.read",propertyId:"property-b"})).rejects.toThrow("permission")});
  it("rejects an unassigned property manager",async()=>{prisma.property.findUnique.mockResolvedValue({organisationId:"org-a"});prisma.membership.findFirst.mockResolvedValue({organisationId:"org-a",role:"PROPERTY_MANAGER"});prisma.propertyAssignment.findUnique.mockResolvedValue(null);await expect(requireAccess({permission:"properties.read",propertyId:"property-a"})).rejects.toThrow("Property access denied")});
  it("allows an assigned property manager only in the trusted property organisation",async()=>{prisma.property.findUnique.mockResolvedValue({organisationId:"org-a"});prisma.membership.findFirst.mockResolvedValue({organisationId:"org-a",role:"PROPERTY_MANAGER"});prisma.propertyAssignment.findUnique.mockResolvedValue({id:"assignment"});await expect(requireAccess({permission:"properties.write",propertyId:"property-a"})).resolves.toEqual({userId:"user-a",organisationId:"org-a",role:"PROPERTY_MANAGER"})});
});
