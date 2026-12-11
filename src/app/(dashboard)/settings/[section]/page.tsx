import {PageHeader}from"@/components/layout/page-header";
import {Settings}from"lucide-react";
import {load}from"@/features/shared/load";
import {ModuleUnavailable}from"@/components/ui/module-unavailable";
import {SettingsNav}from"@/components/layout/settings-nav";
import {notFound}from"next/navigation";
import {PreferencesForm}from"@/features/settings/preferences-form";
import {getUserPreferencesForUser}from"@/lib/database/repositories/preferences";

export default async function SettingsSection({params}:{params:Promise<{section:string}>}){const{section}=await params;if(section==="preferences"){const result=await load(getUserPreferencesForUser);return <><PageHeader title="Preferences" description="Choose personal property-list and display defaults." crumbs={[{label:"Settings",href:"/settings"},{label:"Preferences"}]}/><SettingsNav/>{result.unavailable?<ModuleUnavailable state={result.unavailable}/>:<PreferencesForm initial={result.data}/>}</>}if(!["profile","security"].includes(section))notFound();const title=section==="profile"?"My profile":"Security";return <><PageHeader title={title} crumbs={[{label:"Settings",href:"/settings"},{label:title}]}/><SettingsNav/><div className="card coming-soon"><div><Settings/><h2>{title}</h2><p>{section==="security"?"Password changes are handled through the secure reset flow. Use “Forgot password” on the sign-in screen to receive a reset link.":"Profile editing is not available yet. Your name and email come from your sign-in account."}</p></div></div></>}
