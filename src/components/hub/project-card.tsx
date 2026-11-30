import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { projectStatusLabels, type Project } from "@/content/projects";
import { GitHubIcon } from "./brand-icons";

interface ProjectCardProps {
  project: Project;
}

export function ProjectCard({ project }: ProjectCardProps) {
  return (
    <article className="hub-project-card">
      <span className="hub-project-card-mark" aria-hidden="true" />
      <div className="hub-project-card-head">
        <h3>
          <Link href={`/projects/${project.slug}`}>{project.title}</Link>
        </h3>
        <span className="hub-status">{projectStatusLabels[project.status]}</span>
      </div>
      <p className="hub-project-card-subtitle">{project.subtitle}</p>
      <p className="hub-project-card-summary">{project.summary}</p>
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
      <div className="hub-project-card-links">
        <Link
          className="hub-text-link"
          href={`/projects/${project.slug}`}
          aria-label={`${project.title} 详情`}
        >
          详情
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
        ) : null}
      </div>
    </article>
  );
}
