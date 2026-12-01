import type { MetadataRoute } from "next";
import { projects } from "@/content/projects";
import { siteConfig } from "@/content/site";
import { readGames, readPosts } from "@/lib/site-content";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = [
    "",
    "/projects",
    "/games",
    "/music",
    "/journal",
    "/about",
    "/privacy",
    "/terms",
  ];

  const projectPages = projects.map((project) => `/projects/${project.slug}`);
  const [games, posts] = await Promise.all([readGames(), readPosts()]);
  const gamePages = games.map((game) => `/games/${game.slug}`);
  const postPages = posts.map((post) => `/journal/${post.slug}`);

  return [...pages, ...projectPages, ...gamePages, ...postPages].map((path) => ({
    url: `${siteConfig.url}${path}`,
    changeFrequency: path === "" ? "weekly" : "monthly",
    priority: path === "" ? 1 : 0.7,
  }));
}
