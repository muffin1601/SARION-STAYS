import { ShieldCheck, UserPlus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { InviteForm } from "@/features/staff/invite-form";
import { isSupabaseConfigured } from "@/lib/env";
import { isPrismaConfigured } from "@/lib/prisma/client";
import { listStaffForUser } from "@/lib/database/repositories/staff";

export const metadata={title:"Staff & Roles"};

export default async function StaffPage(){
  let authorised=false;
  let staff:Awaited<ReturnType<typeof listStaffForUser>>=[];
  if(isSupabaseConfigured()&&isPrismaConfigured()){
    try{staff=await listStaffForUser();authorised=true}catch{authorised=false}
  }
  return <><PageHeader eyebrow="Access control" title="Staff & roles" description="Invite staff and control access by organisation, role, and assigned property."/>
    {!authorised&&isSupabaseConfigured()&&isPrismaConfigured()?<section className="card coming-soon"><div><ShieldCheck/><h2>Restricted area</h2><p>Only owners and administrators can view staff membership details or send invitations.</p></div></section>:
    <div className="detail-grid"><section className="card section-card"><div className="section-heading"><div><h2>Team members</h2><p>Active and pending organisation memberships</p></div></div>{staff.length?<ul className="checklist">{staff.map(m=><li key={m.id}><ShieldCheck size={17}/><strong>{m.profiles?.full_name||m.profiles?.email||"Invited user"}</strong><span>{m.role.replaceAll("_"," ")} · {m.status}</span></li>)}</ul>:<div className="empty-state"><div className="empty-icon"><ShieldCheck/></div><h3>No staff records yet</h3><p>Owner access is created by the private bootstrap procedure. Staff join only by invitation.</p></div>}</section><aside className="card section-card"><div className="section-heading"><div><h2>Invite staff</h2><p>No public registration is available</p></div><UserPlus size={19}/></div><InviteForm/></aside></div>}
  </>;
}
