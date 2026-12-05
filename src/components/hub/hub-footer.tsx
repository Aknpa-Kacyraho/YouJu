import Link from "next/link";
import { icp, police } from "@/content/legal";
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
          <Link href="/privacy">隐私</Link>
          <Link href="/terms">条款</Link>
        </nav>
        <p className="hub-footer-meta">
          <span>{siteConfig.playLive ? "游局" : "游局 · 准备开放"}</span>
          <span>备案网站名称：{icp.siteName}</span>
          <span>© {new Date().getFullYear()} Kacyraho</span>
          <a
            className="hub-footer-icp"
            href={icp.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {icp.number}
          </a>
          <a
            className="hub-footer-icp"
            href={police.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {police.number}
          </a>
        </p>
      </div>
    </footer>
  );
}
