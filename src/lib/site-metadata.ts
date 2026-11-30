import type { Metadata } from "next";
import { siteConfig } from "@/content/site";

export const SITE_OG_IMAGE = "/hub/og.png";

interface SitePageMetadataInput {
  title: string;
  description: string;
  path: string;
  absoluteTitle?: boolean;
}

/**
 * 统一生成站点页面 metadata，确保 canonical、Open Graph 与 Twitter Card 一致。
 * Home 使用 absoluteTitle；其他页面沿用根布局的 "%s · Kacyraho" 标题模板。
 */
export function sitePageMetadata({
  title,
  description,
  path,
  absoluteTitle = false,
}: SitePageMetadataInput): Metadata {
  const canonical = path === "/" ? siteConfig.url : `${siteConfig.url}${path}`;
  const fullTitle = absoluteTitle ? title : `${title} · ${siteConfig.name}`;

  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: { canonical },
    openGraph: {
      type: "website",
      siteName: siteConfig.name,
      title: fullTitle,
      description,
      url: canonical,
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
      title: fullTitle,
      description,
      images: [SITE_OG_IMAGE],
    },
  };
}
