import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return { name:"Sarion Stays PMS", short_name:"Sarion Stays", description:"Private property management", start_url:"/dashboard", display:"standalone", background_color:"#f8f6f2", theme_color:"#202020", icons:[{ src:"/branding/sarion-stays-emblem.png", sizes:"1024x1024", type:"image/png", purpose:"any" }] };
}
