"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { SiteNavItem } from "@/content/site";

/**
 * Production URLs are rewritten by the host router (`/projects` → `/site/projects`),
 * and local development can visit `/site/projects` directly. Normalize both so the
 * same nav item is marked current on either entry.
 */
export function normalizeSitePathname(pathname: string | null): string {
  let path = pathname ?? "/";

  if (path === "/site") {
    path = "/";
  } else if (path.startsWith("/site/")) {
    path = path.slice("/site".length);
  }

  if (path.length > 1) {
    path = path.replace(/\/+$/, "");
  }

  return path || "/";
}

export function isSiteNavActive(href: string, pathname: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

export function HubNav({ items }: { items: SiteNavItem[] }) {
  const pathname = normalizeSitePathname(usePathname());

  return (
    <nav className="hub-nav" aria-label="主导航">
      {items.map((item) => {
        const active = isSiteNavActive(item.href, pathname);

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
