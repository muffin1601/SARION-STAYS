import {PageHeader}from"@/components/layout/page-header";
import {Settings}from"lucide-react";
import {load}from"@/features/shared/load";
import {ModuleUnavailable}from"@/components/ui/module-unavailable";
import {SettingsNav}from"@/components/layout/settings-nav";
import {notFound}from"next/navigation";
import {PreferencesForm}from"@/features/settings/preferences-form";
import {getUserPreferencesForUser}from"@/lib/database/repositories/preferences";
import {ThemeSwitcher}from"@/components/theme/theme-switcher";
import {ProfileForm,PasswordForm}from"@/features/settings/account-forms";
import {getViewer}from"@/lib/auth";
import {getPrisma,isPrismaConfigured}from"@/lib/prisma/client";

export default async function SettingsSection({params}:{params:Promise<{section:string}>}){const{section}=await params;if(section==="preferences"){const result=await load(getUserPreferencesForUser);return <><PageHeader title="Preferences" description="Choose personal property-list and display defaults." crumbs={[{label:"Settings",href:"/settings"},{label:"Preferences"}]}/><SettingsNav/><div className="stack-gap"><section className="card form-shell"><div className="form-section"><h2>Appearance</h2><p>Choose light, dark, or follow your device. Saved on this browser.</p><div><ThemeSwitcher className="theme-switch-lg"/></div></div></section>{result.unavailable?<ModuleUnavailable state={result.unavailable}/>:<PreferencesForm initial={result.data}/>}</div></>}if(!["profile","security"].includes(section))notFound();const title=section==="profile"?"My profile":"Password";const viewer=await getViewer();
  const header=<PageHeader title={title} description={section==="profile"?"Your name and contact number.":"Change the password you sign in with."} crumbs={[{label:"Settings",href:"/settings"},{label:title}]}/>;
  if(!viewer)return <>{header}<SettingsNav/><div className="card coming-soon"><div><Settings/><h2>{title}</h2><p>Sign in to manage your account.</p></div></div></>;
  if(section==="security")return <>{header}<SettingsNav/><div className="stack-gap"><PasswordForm/></div></>;
  const profile=isPrismaConfigured()?await getPrisma().profile.findUnique({where:{id:viewer.id},select:{fullName:true,phone:true}}).catch(()=>null):null;
  return <>{header}<SettingsNav/><div className="stack-gap"><ProfileForm initial={{fullName:profile?.fullName||viewer.user_metadata?.full_name||"",phone:profile?.phone||viewer.user_metadata?.phone||"",email:viewer.email||""}}/></div></>}
