import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { Project } from "@/content/projects";

interface ProjectIndexProps {
  projects: Project[];
}

export function ProjectIndex({ projects }: ProjectIndexProps) {
  return (
    <ul className="hub-project-index" aria-label="开源项目">
      {projects.map((project) => (
        <li key={project.slug}>
          <Link className="hub-project-index-row" href={`/projects/${project.slug}`}>
            <span className="hub-project-index-mark" aria-hidden="true" />
            <span className="hub-project-index-main">
              <strong>{project.title}</strong>
              <span>{project.subtitle}</span>
            </span>
            <span className="hub-project-index-meta">{project.stack[0]}</span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
