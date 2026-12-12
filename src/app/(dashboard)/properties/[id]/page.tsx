import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Building2, CalendarDays, DoorOpen, MapPin } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { SettingsNav } from "@/components/layout/settings-nav";
import { StatusBadge } from "@/components/ui/status-badge";
import { getProperty } from "@/features/properties/queries";
import { UnitForm, type UnitInitial } from "@/features/properties/unit-channel-forms";
import { AmenityManager } from "@/features/properties/configuration-forms";
import { ImageManager } from "@/features/properties/image-manager";

export default async function PropertyPage({params}:{params:Promise<{id:string}>}){
  const{id}=await params;const property=await getProperty(id);if(!property)notFound();
  const activeUnits=property.units.filter((unit)=>unit.status!=="archived");
  return <>
    <PageHeader title="Apartment" crumbs={[{label:"Settings",href:"/settings"},{label:"Apartment"}]} description="Address, check-in times, capacity, amenities and photos." actions={<Link href={`/properties/${id}/edit`} className="button button-secondary">Edit details</Link>}/><SettingsNav/>
    <section className="card"><div className="detail-hero"><div className="detail-thumb"><Building2 size={26}/></div><div className="detail-info"><h2>{property.name}</h2><p><MapPin size={13}/>{property.address}, {property.city}, {property.state} {property.postal_code}</p><div className="detail-badges"><StatusBadge status={property.status}/>{activeUnits.length>1?<StatusBadge status="units" tone="neutral" label={`${activeUnits.length} units`}/>:null}</div></div></div><nav className="tabs"><a href="#overview">Overview</a><a href="#units">Capacity</a>{property.available_amenities.length?<a href="#amenities">Amenities</a>:null}<a href="#images">Photos</a></nav></section>
    <div className="detail-grid"><div>
      <section className="card section-card" id="overview"><div className="section-heading"><div><h2>Overview</h2><p>Check-in and check-out times guests see</p></div></div><dl className="definition-list"><div><dt>Status</dt><dd className="cap">{property.status}</dd></div><div><dt>Check-in</dt><dd>{property.default_check_in}</dd></div><div><dt>Check-out</dt><dd>{property.default_check_out}</dd></div><div><dt>Timezone</dt><dd>{property.timezone}</dd></div><div><dt>Currency</dt><dd>{property.currency}</dd></div></dl></section>
      <section className="card section-card" id="units"><div className="section-heading"><div><h2>Capacity</h2><p>How many guests the apartment sleeps, beds and bathrooms</p></div></div>{activeUnits.length?<div className="stack">{activeUnits.map((unit)=><details key={unit.id} open={activeUnits.length===1}><summary><DoorOpen size={16}/><strong>{unit.name}</strong><span>{unit.code} · up to {unit.max_occupancy} guests</span></summary><div className="details-body"><UnitForm propertyId={id} initial={unit as UnitInitial}/></div></details>)}</div>:<p className="empty-inline">No bookable space set up yet.</p>}{activeUnits.length?null:<details className="add-details" open><summary className="button button-secondary">+ Set up capacity</summary><div className="details-body"><UnitForm propertyId={id}/></div></details>}</section>
      {property.available_amenities.length?<section className="card section-card" id="amenities"><div className="section-heading"><div><h2>Amenities</h2><p>What guests get at the apartment</p></div></div><AmenityManager propertyId={id} amenities={property.available_amenities} selected={property.amenity_ids} units={activeUnits}/></section>:null}
      <section className="card section-card" id="images"><div className="section-heading"><div><h2>Photos</h2><p>Upload photos and choose the main one</p></div></div><ImageManager propertyId={id} organisationId={property.organisation_id} initial={property.property_images}/></section>
    </div><aside><section className="card section-card sticky-aside"><div className="section-heading"><div><h2>Portal calendars</h2><p>Airbnb, Booking.com and other portals are connected from the calendar.</p></div></div><Link className="button button-secondary" href="/calendar"><CalendarDays size={16}/>Open calendar<ArrowRight size={15}/></Link></section></aside></div>
  </>;
}
