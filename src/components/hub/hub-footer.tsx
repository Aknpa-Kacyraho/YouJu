import Link from "next/link";
import { siteConfig } from "@/content/site";

export function HubFooter() {
  return (
    <footer className="hub-footer">
      <div className="hub-footer-inner">
        <div className="hub-footer-identity">
          <p className="hub-footer-brand">KACYRAHO</p>
          <p className="hub-footer-copy">Personal Digital Space</p>
        </div>
        <nav className="hub-footer-nav" aria-label="页脚导航">
          {siteConfig.nav.map((item) => (
            <Link key={item.href} href={item.href}>
              {item.label}
            </Link>
          ))}
        </nav>
        <p className="hub-footer-meta">
          <span>{siteConfig.playLive ? "游局" : "游局 · 准备开放"}</span>
          <span>© {new Date().getFullYear()} Kacyraho</span>
        </p>
      </div>
    </footer>
  );
}
