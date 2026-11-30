import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { siteConfig } from "@/content/site";
import { HubNav } from "./hub-nav";

export function HubHeader() {
  return (
    <>
      <a className="hub-skip" href="#main">
        跳到主内容
      </a>
      <header className="hub-header">
        <div className="hub-header-inner">
          <Link
            className="hub-brand"
            href="/"
            aria-label="KACYRAHO Personal Digital Space 首页"
          >
            <span className="hub-brand-mark" aria-hidden="true">
              K
            </span>
            <span className="hub-brand-copy">
              <strong>KACYRAHO</strong>
              <small>Personal Digital Space</small>
            </span>
          </Link>
          <HubNav items={siteConfig.nav} />
          {siteConfig.playLive ? (
            <a
              className="hub-header-link"
              href={siteConfig.playUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              游局
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          ) : null}
        </div>
      </header>
    </>
  );
}
