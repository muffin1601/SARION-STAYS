import { describe, expect, it } from "vitest";
import { channelListingSchema, propertySchema, unitSchema } from "@/lib/validations/property";

const validProperty={name:"Casa Sol",code:"CASA-01",propertyType:"apartment",status:"active",shortDescription:"",description:"",country:"India",state:"Goa",city:"Panaji",locality:"",address:"12 Beach Road",postalCode:"403001",latitude:"",longitude:"",checkInTime:"14:00",checkOutTime:"11:00",timezone:"Asia/Kolkata",currency:"INR",phone:"",email:"",autoCreateUnit:true};
describe("property validation",()=>{
  it("accepts a complete property",()=>expect(propertySchema.safeParse(validProperty).success).toBe(true));
  it("rejects unsafe property codes",()=>expect(propertySchema.safeParse({...validProperty,code:"code with spaces"}).success).toBe(false));
  it("rejects impossible coordinates",()=>expect(propertySchema.safeParse({...validProperty,latitude:91}).success).toBe(false));
});
describe("unit validation",()=>{
  const unit={propertyId:"3f4f2196-82e9-4e13-9d6b-fc5fbd67ea45",name:"Suite",code:"S1",unitType:"suite",maxOccupancy:2,adultsCapacity:2,childrenCapacity:0,beds:1,bathrooms:1};
  it("requires positive occupancy",()=>expect(unitSchema.safeParse({...unit,maxOccupancy:0}).success).toBe(false));
  it("rejects adult or child capacities above maximum occupancy",()=>{expect(unitSchema.safeParse({...unit,adultsCapacity:3}).success).toBe(false);expect(unitSchema.safeParse({...unit,childrenCapacity:3}).success).toBe(false)});
});
describe("channel mapping validation",()=>{it("rejects malformed listing URLs",()=>expect(channelListingSchema.safeParse({propertyId:"3f4f2196-82e9-4e13-9d6b-fc5fbd67ea45",platformId:"3f4f2196-82e9-4e13-9d6b-fc5fbd67ea45",externalListingId:"123",externalListingName:"Listing",listingUrl:"not-a-url"}).success).toBe(false))});
