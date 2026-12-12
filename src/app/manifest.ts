import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return { name:"Sarion Stays PMS", short_name:"Sarion Stays", description:"Private property management", start_url:"/dashboard", display:"standalone", background_color:"#f8f6f2", theme_color:"#202020", icons:[{ src:"/branding/sarion-stays-icon-192.png", sizes:"192x192", type:"image/png", purpose:"any" },{ src:"/branding/sarion-stays-icon-512.png", sizes:"512x512", type:"image/png", purpose:"any" }] };
}
