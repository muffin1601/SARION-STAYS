"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { isSupabaseConfigured } from "@/lib/env";
import { isPrismaConfigured } from "@/lib/prisma/client";
import { archivePropertyForUser, createPropertyForUser, updatePropertyForUser } from "@/lib/database/repositories/properties";
import { archiveUnitForUser, createUnitForUser, updateUnitForUser } from "@/lib/database/repositories/units";
import { archiveChannelListingForUser, createChannelListingForUser, updateChannelListingForUser } from "@/lib/database/repositories/channel-listings";
import { createPropertyImageForUser, deletePropertyImageForUser, reorderPropertyImagesForUser, setPrimaryPropertyImageForUser } from "@/lib/database/repositories/images";
import { setPropertyAmenitiesForUser, setPropertyAssignmentsForUser, setUnitAmenitiesForUser } from "@/lib/database/repositories/property-configuration";
import { createClient } from "@/lib/supabase/server";
import { channelListingSchema, idListSchema, propertySchema, unitSchema, type PropertyInput } from "@/lib/validations/property";

type Result = { ok: boolean; id?: string; error?: string };

export async function createProperty(input: PropertyInput): Promise<Result> {
  if (!isSupabaseConfigured()||!isPrismaConfigured()) return { ok:false,error:"Connect Supabase and Prisma before creating properties." };
  const parsed = propertySchema.safeParse(input);
  if (!parsed.success) return { ok:false,error:parsed.error.issues[0]?.message || "Check the form fields." };
  try {
    const data=await createPropertyForUser(parsed.data);
    revalidatePath("/dashboard");revalidatePath("/properties");
    return { ok:true,id:data.id };
  } catch(error) { return { ok:false,error:error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2002"?"That property code is already in use.":"You do not have permission to create properties." }; }
}

export async function updateProperty(propertyId:string,_organisationId:string,input:PropertyInput):Promise<Result>{
  const parsed=propertySchema.safeParse(input);if(!parsed.success)return{ok:false,error:parsed.error.issues[0]?.message||"Check the form fields."};
  try{const result=await updatePropertyForUser(propertyId,parsed.data);revalidatePath(`/properties/${propertyId}`);revalidatePath("/properties");return{ok:true,id:result.id}}catch(error){return{ok:false,error:error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2002"?"That property code is already in use.":"You do not have permission to update this property."}}
}

export async function archiveProperty(propertyId: string, organisationId: string): Promise<Result> {
  void organisationId;try {await archivePropertyForUser(propertyId);revalidatePath("/properties");return{ok:true}; } catch{return{ok:false,error:"Property could not be archived."}}
}

export async function recordPropertyImage(input:{propertyId:string;storagePath:string;altText?:string;mimeType:string;byteSize:number;sortOrder:number;isPrimary:boolean}){try{return{ok:true,image:await createPropertyImageForUser(input)}}catch{return{ok:false,error:"Image metadata could not be saved."}}}
export async function removePropertyImage(imageId:string,propertyId:string):Promise<Result>{try{const image=await deletePropertyImageForUser({imageId,propertyId});const s=await createClient();await s.storage.from("property-images").remove([image.storagePath]);revalidatePath(`/properties/${propertyId}`);return{ok:true}}catch{return{ok:false,error:"Image could not be removed."}}}

export async function setPrimaryPropertyImage(imageId:string,propertyId:string):Promise<Result>{try{await setPrimaryPropertyImageForUser({imageId,propertyId});revalidatePath(`/properties/${propertyId}`);return{ok:true}}catch{return{ok:false,error:"Primary image could not be changed."}}}

export async function reorderPropertyImages(propertyId:string,imageIds:string[]):Promise<Result>{const parsed=idListSchema.safeParse(imageIds);if(!parsed.success)return{ok:false,error:"Image order is invalid."};try{await reorderPropertyImagesForUser({propertyId,imageIds:parsed.data});revalidatePath(`/properties/${propertyId}`);return{ok:true}}catch{return{ok:false,error:"Image order could not be saved. Refresh and try again."}}}

export async function createUnit(input: unknown): Promise<Result> {
  const parsed=unitSchema.safeParse(input);if(!parsed.success)return{ok:false,error:parsed.error.issues[0]?.message};
  try{const data=await createUnitForUser(parsed.data);revalidatePath(`/properties/${parsed.data.propertyId}`);return{ok:true,id:data.id}}catch(error){return{ok:false,error:error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2002"?"That unit code is already used on this property.":"You do not have permission to add units."}}
}

export async function updateUnit(unitId:string,input:unknown):Promise<Result>{const parsed=unitSchema.safeParse(input);if(!parsed.success)return{ok:false,error:parsed.error.issues[0]?.message};try{await updateUnitForUser(unitId,parsed.data);revalidatePath(`/properties/${parsed.data.propertyId}`);return{ok:true,id:unitId}}catch(error){return{ok:false,error:error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2002"?"That unit code is already used on this property.":"You do not have permission to update this unit."}}}

export async function archiveUnit(unitId:string,propertyId:string):Promise<Result>{try{await archiveUnitForUser(unitId,propertyId);revalidatePath(`/properties/${propertyId}`);return{ok:true,id:unitId}}catch{return{ok:false,error:"This unit could not be archived."}}}

export async function createChannelListing(input: unknown): Promise<Result> {
  const parsed=channelListingSchema.safeParse(input);if(!parsed.success)return{ok:false,error:parsed.error.issues[0]?.message};
  try{const data=await createChannelListingForUser(parsed.data);revalidatePath(`/properties/${parsed.data.propertyId}`);return{ok:true,id:data.id}}catch(error){return{ok:false,error:error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2002"?"This active external listing is already mapped.":"You do not have permission to manage mappings."}}
}

export async function updateChannelListing(listingId:string,input:unknown):Promise<Result>{const parsed=channelListingSchema.safeParse(input);if(!parsed.success)return{ok:false,error:parsed.error.issues[0]?.message};try{await updateChannelListingForUser(listingId,parsed.data);revalidatePath(`/properties/${parsed.data.propertyId}`);return{ok:true,id:listingId}}catch(error){return{ok:false,error:error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2002"?"This active external listing is already mapped.":"You do not have permission to update this mapping."}}}

export async function archiveChannelListing(listingId:string,propertyId:string):Promise<Result>{try{await archiveChannelListingForUser(listingId,propertyId);revalidatePath(`/properties/${propertyId}`);return{ok:true,id:listingId}}catch{return{ok:false,error:"This channel mapping could not be archived."}}}

export async function updatePropertyAmenities(propertyId:string,amenityIds:string[]):Promise<Result>{const parsed=idListSchema.safeParse(amenityIds);if(!parsed.success)return{ok:false,error:"Amenity selection is invalid."};try{await setPropertyAmenitiesForUser(propertyId,parsed.data);revalidatePath(`/properties/${propertyId}`);return{ok:true}}catch{return{ok:false,error:"Amenity selection could not be saved."}}}

export async function updateUnitAmenities(propertyId:string,unitId:string,amenityIds:string[]):Promise<Result>{const parsed=idListSchema.safeParse(amenityIds);if(!parsed.success)return{ok:false,error:"Amenity selection is invalid."};try{await setUnitAmenitiesForUser(propertyId,unitId,parsed.data);revalidatePath(`/properties/${propertyId}`);return{ok:true}}catch{return{ok:false,error:"Unit amenities could not be saved."}}}

export async function updatePropertyAssignments(propertyId:string,userIds:string[]):Promise<Result>{const parsed=idListSchema.safeParse(userIds);if(!parsed.success)return{ok:false,error:"Staff selection is invalid."};try{await setPropertyAssignmentsForUser(propertyId,parsed.data);revalidatePath(`/properties/${propertyId}`);return{ok:true}}catch{return{ok:false,error:"Staff assignments could not be saved."}}}
