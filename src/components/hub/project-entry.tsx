import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Play } from "lucide-react";
import { projectStatusLabels, type Project } from "@/content/projects";
import { GitHubIcon } from "./brand-icons";

interface ProjectEntryProps {
  project: Project;
  withCover?: boolean;
}

export function ProjectEntry({ project, withCover = false }: ProjectEntryProps) {
  const cover = withCover ? project.screenshots[0] : undefined;

  return (
    <article
      className={`hub-project-entry${cover ? " hub-project-entry--covered" : ""}`}
    >
      <div className="hub-project-body">
        <div className="hub-project-heading">
          <h3>
            <Link href={`/projects/${project.slug}`}>{project.title}</Link>
          </h3>
          <span className="hub-status">{projectStatusLabels[project.status]}</span>
        </div>
        <p className="hub-project-subtitle">{project.subtitle}</p>
        <p className="hub-project-summary">{project.summary}</p>
        <p className="hub-project-stack">{project.stack.join(" / ")}</p>
        {project.version || project.license || project.tags?.length ? (
          <p className="hub-project-badges">
            {project.version ? <span>{project.version}</span> : null}
            {project.license ? <span>{project.license}</span> : null}
            {project.tags?.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </p>
        ) : null}
        <div className="hub-project-links">
          <Link
            className="hub-text-link"
            href={`/projects/${project.slug}`}
            aria-label={`${project.title} 查看项目`}
          >
            查看项目
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
          {project.repoUrl ? (
            <a
              className="hub-text-link"
              href={project.repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${project.title} GitHub（在新窗口打开）`}
            >
              <GitHubIcon size={15} aria-hidden="true" />
              GitHub
            </a>
          ) : (
            <span className="hub-text-muted">
              <GitHubIcon size={15} aria-hidden="true" />
              GitHub 仓库暂不公开
            </span>
          )}
          {project.demoUrl ? (
            <a
              className="hub-text-link"
              href={project.demoUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${project.title} 在线体验（在新窗口打开）`}
            >
              <Play size={15} aria-hidden="true" />
              在线体验
            </a>
          ) : (
            <span className="hub-text-muted">
              <Play size={15} aria-hidden="true" />
              {project.demoLabel ?? "在线体验待开放"}
            </span>
          )}
        </div>
      </div>
      {cover ? (
        <div className="hub-project-cover">
          <Image
            src={cover.src}
            alt={cover.alt}
            width={1296}
            height={837}
            unoptimized
            sizes="(max-width: 900px) 100vw, 40vw"
          />
        </div>
      ) : null}
    </article>
  );
}
