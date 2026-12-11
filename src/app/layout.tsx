import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Sarion Stays", template: "%s · Sarion Stays" },
  description: "Private property management for Sarion Stays",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/branding/sarion-stays-emblem.png", apple: "/branding/sarion-stays-emblem.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#202020" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning><body suppressHydrationWarning>{children}</body></html>;
}
