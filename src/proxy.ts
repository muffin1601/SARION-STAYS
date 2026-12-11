import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isPathDisabled } from "@/config/features";

export async function proxy(request: NextRequest) {
  // Switched-off sections (config/features.ts) are unreachable by URL, not just hidden from navigation.
  if(isPathDisabled(request.nextUrl.pathname)){
    if(request.nextUrl.pathname.startsWith("/api/"))return NextResponse.json({error:"Not found"},{status:404});
    const target=request.nextUrl.clone();target.pathname="/dashboard";target.search="";return NextResponse.redirect(target);
  }
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!url||!key)return NextResponse.next({request});
  let response=NextResponse.next({request});
  const supabase=createServerClient(url,key,{global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(10000)})},cookies:{getAll:()=>request.cookies.getAll(),setAll(items){items.forEach(({name,value})=>request.cookies.set(name,value));response=NextResponse.next({request});items.forEach(({name,value,options})=>response.cookies.set(name,value,options));}}});
  const path=request.nextUrl.pathname;
  // Machine-to-machine endpoints authenticate themselves (export token / CRON_SECRET) and must never be redirected to /login.
  if(path.startsWith("/api/calendar/export/")||path.startsWith("/api/cron/"))return NextResponse.next({request});
  const isAuth=path==="/login"||path==="/forgot-password"||path==="/reset-password"||path==="/auth/confirm";
  let user=null;try{({data:{user}}=await supabase.auth.getUser());}catch{/* auth server unreachable: treat as signed out */}
  const isServerAction=request.headers.has("next-action");
  // Server actions enforce access themselves (requireAccess); a redirect here breaks them with "unexpected response".
  if(!user&&!isAuth&&!isServerAction){const target=request.nextUrl.clone();target.pathname="/login";target.searchParams.set("next",request.nextUrl.pathname);return NextResponse.redirect(target)}
  if(user&&request.nextUrl.pathname==="/login"){const target=request.nextUrl.clone();target.pathname="/dashboard";return NextResponse.redirect(target)}
  return response;
}
export const config={matcher:["/((?!_next/static|_next/image|branding|favicon.ico|manifest.webmanifest).*)"]};
