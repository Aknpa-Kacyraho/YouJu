import type { Metadata, Viewport } from "next";
import "./hub.css";
import { CursorGlow } from "@/components/hub/cursor-glow";
import { HubFooter } from "@/components/hub/hub-footer";
import { HubHeader } from "@/components/hub/hub-header";
import { SiteAtmosphere } from "@/components/hub/site-atmosphere";
import { siteConfig } from "@/content/site";
import { SITE_OG_IMAGE } from "@/lib/site-metadata";

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    absolute: siteConfig.title,
    template: "%s · Kacyraho",
  },
  description: siteConfig.description,
  icons: {
    icon: "/site/icon.png",
  },
  openGraph: {
    type: "website",
    siteName: siteConfig.name,
    title: siteConfig.title,
    description: siteConfig.description,
    url: siteConfig.url,
    images: [
      {
        url: SITE_OG_IMAGE,
        width: 1200,
        height: 630,
        alt: siteConfig.title,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: siteConfig.title,
    description: siteConfig.description,
    images: [SITE_OG_IMAGE],
  },
};

export const viewport: Viewport = {
  themeColor: "#0a0b12",
  colorScheme: "dark",
};

export default function SiteLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="hub-shell">
      <SiteAtmosphere />
      <CursorGlow />
      <HubHeader />
      <main className="hub-main" id="main">
        {children}
      </main>
      <HubFooter />
    </div>
  );
}
