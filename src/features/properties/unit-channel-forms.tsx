"use client";
import { askConfirm } from "@/components/ui/dialogs";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { archiveChannelListing, archiveUnit, createChannelListing, createUnit, updateChannelListing, updateUnit } from "./actions";

type Platform = { id: string; name: string };
export type UnitInitial = { id:string;name:string;code:string;unit_type:string;max_occupancy:number;adults_capacity:number;children_capacity:number;beds:number;bathrooms:string;bed_configuration:string|null;notes:string|null };
export type ListingInitial = { id:string;unit_id:string|null;platform_id:string;external_listing_id:string;external_listing_name:string;listing_url:string|null;ical_import_url:string|null;mapping_notes:string|null };

export function UnitForm({ propertyId, initial }: { propertyId: string; initial?: UnitInitial }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState("");
  return <form className="form-grid" onSubmit={(event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = { propertyId, name:form.get("name"),code:form.get("code"),unitType:form.get("unitType"),maxOccupancy:form.get("maxOccupancy"),adultsCapacity:form.get("adultsCapacity"),childrenCapacity:form.get("childrenCapacity"),beds:form.get("beds"),bathrooms:form.get("bathrooms"),bedConfiguration:form.get("bedConfiguration"),notes:form.get("notes") };
    start(async () => { const result = initial ? await updateUnit(initial.id, value) : await createUnit(value); setMessage(result.ok ? `Unit ${initial ? "updated" : "added"} successfully.` : result.error || "Unable to save unit."); if (result.ok && !initial) (event.target as HTMLFormElement).reset(); });
  }}>
    <div className="field"><label>Unit name</label><input name="name" defaultValue={initial?.name} required/></div>
    <div className="field"><label>Unit code</label><input name="code" defaultValue={initial?.code} required/></div>
    <div className="field"><label>Unit type</label><select name="unitType" defaultValue={initial?.unit_type || "entire_place"}><option value="entire_place">Entire place</option><option value="room">Room</option><option value="suite">Suite</option><option value="villa">Villa</option><option value="bed">Bed</option><option value="other">Other</option></select></div>
    <div className="field"><label>Maximum occupancy</label><input name="maxOccupancy" type="number" min="1" defaultValue={initial?.max_occupancy ?? 2} required/></div>
    <div className="field"><label>Adults</label><input name="adultsCapacity" type="number" min="1" defaultValue={initial?.adults_capacity ?? 2} required/></div>
    <div className="field"><label>Children</label><input name="childrenCapacity" type="number" min="0" defaultValue={initial?.children_capacity ?? 0} required/></div>
    <div className="field"><label>Beds</label><input name="beds" type="number" min="0" defaultValue={initial?.beds ?? 1} required/></div>
    <div className="field"><label>Bathrooms</label><input name="bathrooms" type="number" min="0" step="0.5" defaultValue={initial?.bathrooms ?? "1"} required/></div>
    <div className="field full"><label>Bed configuration</label><input name="bedConfiguration" defaultValue={initial?.bed_configuration || ""} placeholder="1 queen bed"/></div>
    <div className="field full"><label>Internal notes</label><textarea name="notes" defaultValue={initial?.notes || ""}/></div>
    {message ? <p className="field full inline-status" role="status">{message}</p> : null}
    <div className="field full action-row"><Button disabled={pending}>{pending ? "Saving…" : initial ? "Save unit" : "Add rentable unit"}</Button>{initial ? <Button type="button" variant="danger" disabled={pending} onClick={async () => { if (!(await askConfirm({ title: `Archive ${initial.name}?`, message: "The unit stops being bookable. Its history is kept.", confirmLabel: "Archive unit", danger: true }))) return; start(async () => { const result=await archiveUnit(initial.id,propertyId);setMessage(result.ok?"Unit archived.":result.error||""); }); }}>Archive unit</Button> : null}</div>
  </form>;
}

export function ChannelForm({ propertyId, units, platforms, initial }: { propertyId:string;units:{id:string;name:string}[];platforms:Platform[];initial?:ListingInitial }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState("");
  return <form className="form-grid" onSubmit={(event) => {
    event.preventDefault(); const form=new FormData(event.currentTarget);
    const value={propertyId,unitId:form.get("unitId"),platformId:form.get("platformId"),externalListingId:form.get("externalListingId"),externalListingName:form.get("externalListingName"),listingUrl:form.get("listingUrl"),icalImportUrl:form.get("icalImportUrl"),mappingNotes:form.get("mappingNotes")};
    start(async()=>{const result=initial?await updateChannelListing(initial.id,value):await createChannelListing(value);setMessage(result.ok?`Mapping ${initial?"updated":"saved"}.`:result.error||"Unable to save mapping.");if(result.ok&&!initial)(event.target as HTMLFormElement).reset();});
  }}>
    <div className="field"><label>Platform</label><select name="platformId" defaultValue={initial?.platform_id || ""} required><option value="">Choose platform</option>{platforms.map(platform=><option value={platform.id} key={platform.id}>{platform.name}</option>)}</select></div>
    <div className="field"><label>Rentable unit</label><select name="unitId" defaultValue={initial?.unit_id || ""}><option value="">Property-level mapping</option>{units.map(unit=><option value={unit.id} key={unit.id}>{unit.name}</option>)}</select></div>
    <div className="field"><label>External listing ID</label><input name="externalListingId" defaultValue={initial?.external_listing_id} required/></div>
    <div className="field"><label>External listing name</label><input name="externalListingName" defaultValue={initial?.external_listing_name} required/></div>
    <div className="field full"><label>Listing URL</label><input name="listingUrl" type="url" defaultValue={initial?.listing_url || ""} placeholder="https://…"/></div>
    <div className="field full"><label>iCal import URL (stored only)</label><input name="icalImportUrl" type="url" defaultValue={initial?.ical_import_url || ""} placeholder="https://…"/></div>
    <div className="field full"><label>Mapping notes</label><textarea name="mappingNotes" defaultValue={initial?.mapping_notes || ""}/></div>
    {message?<p className="field full inline-status" role="status">{message}</p>:null}
    <div className="field full action-row"><Button disabled={pending||!platforms.length}>{pending?"Saving…":initial?"Save mapping":"Save listing mapping"}</Button>{initial?<Button type="button" variant="danger" disabled={pending} onClick={async()=>{if(!(await askConfirm({title:`Archive ${initial.external_listing_name}?`,message:"The listing mapping will be removed from this property.",confirmLabel:"Archive mapping",danger:true})))return;start(async()=>{const result=await archiveChannelListing(initial.id,propertyId);setMessage(result.ok?"Mapping archived.":result.error||"");});}}>Archive mapping</Button>:null}</div>
  </form>;
}
