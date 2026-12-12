"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { updatePropertyAmenities, updatePropertyAssignments, updateUnitAmenities } from "./actions";

type Amenity={id:string;name:string;category:string};
type Unit={id:string;name:string;amenity_ids:string[]};
type Staff={user_id:string;name:string;role:string};

function Checkboxes({options,selected}:{options:Amenity[];selected:string[]}){return <div className="choice-grid">{options.map(option=><label className="checkbox-row" key={option.id}><input type="checkbox" name="selection" value={option.id} defaultChecked={selected.includes(option.id)}/><span><strong>{option.name}</strong><small>{option.category}</small></span></label>)}</div>}

export function AmenityManager({propertyId,amenities,selected,units}:{propertyId:string;amenities:Amenity[];selected:string[];units:Unit[]}){
  const[pending,start]=useTransition();const[message,setMessage]=useState("");
  const save=(form:HTMLFormElement,unitId?:string)=>{const ids=new FormData(form).getAll("selection").map(String);start(async()=>{const result=unitId?await updateUnitAmenities(propertyId,unitId,ids):await updatePropertyAmenities(propertyId,ids);setMessage(result.ok?"Amenity selection saved.":result.error||"");});};
  if(!amenities.length)return <p className="empty-inline">No amenities are configured for this organisation.</p>;
  return <div className="stack"><form className="stack" onSubmit={event=>{event.preventDefault();save(event.currentTarget)}}><h3>Property amenities</h3><Checkboxes options={amenities} selected={selected}/><Button disabled={pending}>Save property amenities</Button></form>{units.map(unit=><details key={unit.id}><summary>{unit.name} amenities</summary><form className="stack" onSubmit={event=>{event.preventDefault();save(event.currentTarget,unit.id)}}><Checkboxes options={amenities} selected={unit.amenity_ids}/><Button disabled={pending}>Save unit amenities</Button></form></details>)}{message?<p className="inline-status ok" role="status">{message}</p>:null}</div>;
}

export function StaffAssignmentManager({propertyId,staff,selected}:{propertyId:string;staff:Staff[];selected:string[]}){const[pending,start]=useTransition();const[message,setMessage]=useState("");if(!staff.length)return <p className="empty-inline">No active assignable staff members.</p>;return <form className="stack" onSubmit={event=>{event.preventDefault();const ids=new FormData(event.currentTarget).getAll("staff").map(String);start(async()=>{const result=await updatePropertyAssignments(propertyId,ids);setMessage(result.ok?"Staff assignments saved.":result.error||"");});}}><div className="choice-grid">{staff.map(person=><label className="checkbox-row" key={person.user_id}><input type="checkbox" name="staff" value={person.user_id} defaultChecked={selected.includes(person.user_id)}/><span><strong>{person.name}</strong><small>{person.role.replaceAll("_"," ")}</small></span></label>)}</div><Button disabled={pending}>{pending?"Saving…":"Save assignments"}</Button>{message?<p className="inline-status ok" role="status">{message}</p>:null}</form>}
