import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Geist, Great_Vibes } from "next/font/google";
import { themeInitScript } from "@/components/theme/theme";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
// Decorative type echoing the logo: a classic serif like "SARION" for headings, a script like "Stays" for accents.
const serif = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600", "700"], style: ["normal", "italic"], variable: "--font-serif", display: "swap" });
const script = Great_Vibes({ subsets: ["latin"], weight: "400", variable: "--font-script", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Sarion Stays", template: "%s · Sarion Stays" },
  description: "Private property management for Sarion Stays",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/branding/sarion-stays-icon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/branding/sarion-stays-icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: { url: "/branding/sarion-stays-icon-180.png", sizes: "180x180", type: "image/png" },
  },
};
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f4f3f0" }, { media: "(prefers-color-scheme: dark)", color: "#121211" }],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className={`${sans.variable} ${serif.variable} ${script.variable}`} data-theme="light" data-theme-pref="system" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeInitScript }} /></head>
    <body suppressHydrationWarning>{children}</body>
  </html>;
}
