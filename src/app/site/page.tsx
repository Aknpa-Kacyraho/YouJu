import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Hero } from "@/components/hub/hero";
import { JournalList } from "@/components/hub/journal-list";
import { ProjectEntry } from "@/components/hub/project-entry";
import { ProjectIndex } from "@/components/hub/project-index";
import { RevealRoot } from "@/components/hub/reveal";
import { SocialLinks } from "@/components/hub/social-links";
import { projects } from "@/content/projects";
import { siteConfig } from "@/content/site";
import { sitePageMetadata } from "@/lib/site-metadata";

export const revalidate = 60;

export const metadata = sitePageMetadata({
  title: siteConfig.title,
  description: siteConfig.description,
  path: "/",
  absoluteTitle: true,
});

export default function SiteHomePage() {
  const youju = projects.find((project) => project.slug === "youju");
  const githubProjects = projects.filter((project) => project.slug !== "youju");

  return (
      <div className="hub-page hub-home">
      <RevealRoot />
      <Hero />

      <section
        className="hub-section"
        data-reveal=""
        aria-labelledby="projects-title"
      >
        <div className="hub-section-heading">
          <p className="hub-section-kicker">SELECTED</p>
          <h2 className="hub-section-title" id="projects-title">
            项目
          </h2>
        </div>
        {youju ? <ProjectEntry project={youju} withCover /> : null}
        <ProjectIndex projects={githubProjects} />
        <p className="hub-note hub-note--action">
          <Link className="hub-text-link" href="/projects">
            查看全部项目
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </p>
      </section>

      <section
        className="hub-section"
        data-reveal=""
        aria-labelledby="interests-title"
      >
        <div className="hub-section-heading">
          <p className="hub-section-kicker">OFF SCREEN</p>
          <h2 className="hub-section-title" id="interests-title">
            游戏与音乐
          </h2>
        </div>
        <div className="hub-entry-list">
          <Link className="hub-entry-row" href="/games">
            <span className="hub-entry-main">
              <strong>游戏</strong>
              <span>玩过的游戏，和一些关于游戏设计的记录。</span>
            </span>
            <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
          <Link className="hub-entry-row" href="/music">
            <span className="hub-entry-main">
              <strong>音乐</strong>
              <span>从歌单里挑出的一些曲子。</span>
            </span>
            <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </section>

      <section
        className="hub-section"
        data-reveal=""
        aria-labelledby="journal-title"
      >
        <div className="hub-section-heading">
          <p className="hub-section-kicker">CHANGELOG</p>
          <h2 className="hub-section-title" id="journal-title">
            更新日志
          </h2>
        </div>
        <JournalList />
        <Link className="hub-text-link" href="/journal">
          查看更新日志
          <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </section>

      <section
        className="hub-section"
        data-reveal=""
        aria-labelledby="elsewhere-title"
      >
        <div className="hub-section-heading">
          <p className="hub-section-kicker">ELSEWHERE</p>
          <h2 className="hub-section-title" id="elsewhere-title">
            其他入口
          </h2>
        </div>
        <SocialLinks />
      </section>
    </div>
  );
}
