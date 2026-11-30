import { ArrowUpRight } from "lucide-react";
import { PageIntro } from "@/components/hub/page-intro";
import { ProjectCard } from "@/components/hub/project-card";
import { ProjectEntry } from "@/components/hub/project-entry";
import { projects } from "@/content/projects";
import { socialLinks } from "@/content/site";
import { sitePageMetadata } from "@/lib/site-metadata";

export const metadata = sitePageMetadata({
  title: "Projects",
  description: "Kacyraho 的项目与开发实验。",
  path: "/projects",
});

export default function ProjectsPage() {
  const github = socialLinks.find((link) => link.id === "github");
  const youju = projects.find((project) => project.slug === "youju");
  const githubProjects = projects.filter((project) => project.slug !== "youju");
  const repoCount = githubProjects.filter((project) => project.repoUrl).length;

  return (
    <div className="hub-page">
      <PageIntro
        title="项目"
        english="Things in progress."
        lead="在做的、做过的，以及一些实验。"
      >
        <p className="hub-index-meta">
          {projects.length} 个项目 / {repoCount} 个公开仓库
        </p>
      </PageIntro>

      <section
        className="hub-section"
        aria-labelledby="current-project-title"
      >
        <div className="hub-section-heading">
          <p className="hub-section-kicker">CURRENT</p>
          <h2 className="hub-section-title" id="current-project-title">
            当前主项目
          </h2>
        </div>
        {youju ? (
          <div className="hub-showcase">
            <ProjectEntry project={youju} withCover />
          </div>
        ) : null}
      </section>

      <section className="hub-section" aria-labelledby="open-source-title">
        <div className="hub-section-heading">
          <p className="hub-section-kicker">OPEN SOURCE</p>
          <h2 className="hub-section-title" id="open-source-title">
            开源项目
          </h2>
        </div>
        <div className="hub-project-grid">
          {githubProjects.map((project) => (
            <ProjectCard key={project.slug} project={project} />
          ))}
        </div>
        <p className="hub-note">
          更多实验与插件：
          {github?.href ? (
            <a
              className="hub-text-link"
              href={github.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub
              <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          ) : (
            "GitHub"
          )}
        </p>
      </section>
    </div>
  );
}
