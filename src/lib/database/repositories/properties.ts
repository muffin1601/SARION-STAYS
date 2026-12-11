import "server-only";

import type { PropertyInput } from "@/lib/validations/property";
import { getAccessiblePropertyIds, requireAccess } from "@/lib/auth/access";
import { getPrisma } from "@/lib/prisma/client";
import { writeAudit } from "./audit";

const statusToDb = { draft: "DRAFT", active: "ACTIVE", inactive: "INACTIVE" } as const;
const statusFromDb = { DRAFT: "draft", ACTIVE: "active", INACTIVE: "inactive", ARCHIVED: "archived" } as const;

const propertyData = (value: PropertyInput) => ({
  name: value.name,
  code: value.code.toUpperCase(),
  propertyType: value.propertyType,
  status: statusToDb[value.status],
  shortDescription: value.shortDescription || null,
  description: value.description || null,
  country: value.country,
  state: value.state,
  city: value.city,
  locality: value.locality || null,
  address: value.address,
  postalCode: value.postalCode,
  latitude: value.latitude || null,
  longitude: value.longitude || null,
  defaultCheckIn: new Date(`1970-01-01T${value.checkInTime}:00.000Z`),
  defaultCheckOut: new Date(`1970-01-01T${value.checkOutTime}:00.000Z`),
  timezone: value.timezone,
  currency: value.currency,
  contactPhone: value.phone || null,
  contactEmail: value.email || null,
});

export async function listPropertiesForUser(input: { search?: string; status?: string; page?: number; pageSize?: number }) {
  const context = await requireAccess({ permission: "properties.read" });
  const accessibleIds = await getAccessiblePropertyIds(context);
  const page = Math.max(input.page ?? 1, 1);
  const prisma = getPrisma();
  const preference = input.pageSize === undefined ? await prisma.userPreference.findUnique({ where: { userId: context.userId }, select: { tablePageSize: true } }) : null;
  const pageSize = Math.min(Math.max(input.pageSize ?? preference?.tablePageSize ?? 24, 10), 100);
  const status = input.status && input.status !== "all" ? statusToDb[input.status as keyof typeof statusToDb] : undefined;
  const search = input.search?.trim();
  const where = {
    organisationId: context.organisationId,
    status: status ?? { not: "ARCHIVED" as const },
    ...(accessibleIds ? { id: { in: accessibleIds } } : {}),
    ...(search ? { OR: [{ name: { contains: search, mode: "insensitive" as const } }, { code: { contains: search, mode: "insensitive" as const } }, { city: { contains: search, mode: "insensitive" as const } }] } : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.property.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, select: { id:true,organisationId:true,name:true,code:true,propertyType:true,status:true,city:true,state:true,country:true,createdAt:true,_count:{select:{units:{where:{status:{not:"ARCHIVED"}}}}} } }),
    prisma.property.count({ where }),
  ]);
  return { items: rows.map((row)=>({id:row.id,organisation_id:row.organisationId,name:row.name,code:row.code,property_type:row.propertyType,status:statusFromDb[row.status],city:row.city,state:row.state,country:row.country,created_at:row.createdAt.toISOString(),units:[{count:row._count.units}]})), total, page, pageSize };
}

export async function getPropertyForUser(id: string) {
  const context = await requireAccess({ permission: "properties.read", propertyId: id });
  const prisma = getPrisma();
  const canManageStaff = context.role === "OWNER" || context.role === "ADMINISTRATOR";
  const [row, availableAmenities, staffOptions] = await Promise.all([prisma.property.findFirst({
    where: { id, organisationId: context.organisationId },
    include: {
      units: { include: { amenities: { select: { amenityId: true } } }, orderBy: { createdAt: "asc" } },
      amenities: { select: { amenityId: true } },
      assignments: { select: { userId: true } },
      images: { orderBy: { sortOrder: "asc" } },
      channelListings: { include: { platform: { select: { name: true, slug: true } } }, orderBy: { createdAt: "desc" } },
    },
  }), prisma.amenity.findMany({ where: { OR: [{ organisationId: context.organisationId }, { organisationId: null }] }, orderBy: [{ category: "asc" }, { name: "asc" }], select: { id: true, name: true, category: true } }), canManageStaff ? prisma.membership.findMany({ where: { organisationId: context.organisationId, status: "ACTIVE", role: { in: ["PROPERTY_MANAGER", "FRONT_DESK", "HOUSEKEEPING"] } }, orderBy: { createdAt: "asc" }, select: { userId: true, role: true, user: { select: { fullName: true, email: true } } } }) : Promise.resolve([])]);
  if (!row) return null;
  return {
    id:row.id,organisation_id:row.organisationId,name:row.name,code:row.code,property_type:row.propertyType,status:statusFromDb[row.status],short_description:row.shortDescription,description:row.description,country:row.country,state:row.state,city:row.city,locality:row.locality,address:row.address,postal_code:row.postalCode,latitude:row.latitude?.toString()??null,longitude:row.longitude?.toString()??null,default_check_in:row.defaultCheckIn.toISOString().slice(11,16),default_check_out:row.defaultCheckOut.toISOString().slice(11,16),timezone:row.timezone,currency:row.currency,contact_phone:row.contactPhone,contact_email:row.contactEmail,
    units:row.units.map((unit)=>({id:unit.id,name:unit.name,code:unit.code,unit_type:unit.unitType,max_occupancy:unit.maxOccupancy,adults_capacity:unit.adultsCapacity,children_capacity:unit.childrenCapacity,beds:unit.beds,bathrooms:unit.bathrooms.toString(),bed_configuration:unit.bedConfiguration,notes:unit.notes,status:statusFromDb[unit.status],amenity_ids:unit.amenities.map((item)=>item.amenityId)})),
    amenity_ids: row.amenities.map((item)=>item.amenityId),
    available_amenities: availableAmenities,
    can_manage_staff: canManageStaff,
    assigned_user_ids: row.assignments.map((item)=>item.userId),
    staff_options: staffOptions.map((membership)=>({user_id:membership.userId,role:membership.role.toLowerCase(),name:membership.user.fullName||membership.user.email||"Unnamed staff member"})),
    property_images:row.images.map((image)=>({id:image.id,storage_path:image.storagePath,alt_text:image.altText,is_primary:image.isPrimary,sort_order:image.sortOrder})),
    channel_listings:row.channelListings.map((listing)=>({id:listing.id,unit_id:listing.unitId,platform_id:listing.platformId,external_listing_id:listing.externalListingId,external_listing_name:listing.externalListingName,listing_url:listing.listingUrl,ical_import_url:listing.icalImportUrl,mapping_notes:listing.mappingNotes,status:statusFromDb[listing.status],integration_status:listing.integrationStatus.toLowerCase(),booking_platforms:{name:listing.platform.name,slug:listing.platform.slug}})),
  };
}

export async function createPropertyForUser(value: PropertyInput) {
  const context = await requireAccess({ permission: "properties.write" });
  if (!(["OWNER", "ADMINISTRATOR"] as const).includes(context.role as "OWNER"|"ADMINISTRATOR")) throw new Error("Only an owner or administrator can create a property.");
  return getPrisma().$transaction(async (tx) => {
    const property = await tx.property.create({ data: { organisationId: context.organisationId, ...propertyData(value) }, select: { id: true } });
    if (value.autoCreateUnit) await tx.unit.create({ data: { organisationId:context.organisationId,propertyId:property.id,name:value.name,code:`${value.code.toUpperCase()}-01`,unitType:"entire_place",maxOccupancy:2,adultsCapacity:2,childrenCapacity:0,beds:1,bathrooms:1,status:"ACTIVE" } });
    await writeAudit(tx,{organisationId:context.organisationId,actorId:context.userId,action:"property.created",entityType:"property",entityId:property.id,metadata:{autoUnit:value.autoCreateUnit}});
    return property;
  });
}

export async function updatePropertyForUser(propertyId:string,value:PropertyInput){const context=await requireAccess({permission:"properties.write",propertyId});return getPrisma().$transaction(async(tx)=>{const before=await tx.property.findFirstOrThrow({where:{id:propertyId,organisationId:context.organisationId},select:{name:true,code:true,status:true}});await tx.property.update({where:{id:propertyId},data:propertyData(value)});await writeAudit(tx,{organisationId:context.organisationId,actorId:context.userId,action:"property.updated",entityType:"property",entityId:propertyId,metadata:{before,after:{name:value.name,code:value.code.toUpperCase(),status:value.status}}});return{id:propertyId}})}

export async function archivePropertyForUser(propertyId:string){const context=await requireAccess({permission:"properties.write",propertyId});return getPrisma().$transaction(async(tx)=>{const before=await tx.property.findFirstOrThrow({where:{id:propertyId,organisationId:context.organisationId},select:{status:true,archivedAt:true}});await tx.property.update({where:{id:propertyId},data:{status:"ARCHIVED",archivedAt:new Date()}});await writeAudit(tx,{organisationId:context.organisationId,actorId:context.userId,action:"property.archived",entityType:"property",entityId:propertyId,metadata:{before}});return{id:propertyId}})}
