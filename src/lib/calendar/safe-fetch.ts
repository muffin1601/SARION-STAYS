import "server-only";
import { lookup } from "node:dns/promises";
import net from "node:net";

export const isBlockedRemoteAddress = (address: string) => {
  if (net.isIP(address) === 4) { const [a,b] = address.split(".").map(Number); return a===10 || a===127 || a===0 || (a===169&&b===254) || (a===172&&b>=16&&b<=31) || (a===192&&b===168) || a>=224; }
  const normalized=address.toLowerCase(); return normalized==="::1" || normalized.startsWith("fc") || normalized.startsWith("fd") || normalized.startsWith("fe80:") || normalized==="::";
};

type Resolver = (hostname: string) => Promise<Array<{ address: string }>>;
const resolveHost: Resolver = (hostname) => lookup(hostname, { all: true, verbatim: true });

export async function validateRemoteIcalUrl(input: string, resolver: Resolver = resolveHost) {
  const url = new URL(input);
  if (url.protocol !== "https:" || url.username || url.password || url.port) throw new Error("Use a credential-free HTTPS calendar URL.");
  const records = await resolver(url.hostname);
  if (!records.length || records.some((record) => isBlockedRemoteAddress(record.address))) throw new Error("This calendar host is not allowed.");
  return url;
}

export async function fetchRemoteIcal(input: string, options: { resolver?: Resolver; request?: typeof fetch } = {}) {
  const resolver = options.resolver ?? resolveHost;
  const request = options.request ?? fetch;
  let url = await validateRemoteIcalUrl(input, resolver);
  for (let redirect=0; redirect<=3; redirect++) {
    const response=await request(url,{redirect:"manual",signal:AbortSignal.timeout(12_000),headers:{accept:"text/calendar,text/plain;q=0.9"}});
    if ([301,302,303,307,308].includes(response.status)) { const location=response.headers.get("location"); if(!location) throw new Error("Calendar redirect is invalid."); url=await validateRemoteIcalUrl(new URL(location,url).toString(),resolver); continue; }
    if (!response.ok) throw new Error("Calendar provider could not be reached.");
    const length=Number(response.headers.get("content-length")||0); if(length>1_000_000) throw new Error("Calendar feed exceeds the 1 MB limit.");
    const body=await response.text(); if(Buffer.byteLength(body,"utf8")>1_000_000) throw new Error("Calendar feed exceeds the 1 MB limit."); return body;
  }
  throw new Error("Calendar feed redirected too many times.");
}
