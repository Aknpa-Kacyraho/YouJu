import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Play } from "lucide-react";
import { GitHubIcon } from "@/components/hub/brand-icons";
import { getProject, projectStatusLabels, projects } from "@/content/projects";
import { sitePageMetadata } from "@/lib/site-metadata";

interface ProjectPageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export function generateStaticParams(): Array<{ slug: string }> {
  return projects.map((project) => ({ slug: project.slug }));
}

export async function generateMetadata({
  params,
}: ProjectPageProps): Promise<Metadata> {
  const { slug } = await params;
  const project = getProject(slug);
  if (!project) return {};
  return sitePageMetadata({
    title: project.title,
    description: project.summary,
    path: `/projects/${project.slug}`,
  });
}

export default async function ProjectPage({ params }: ProjectPageProps) {
  const { slug } = await params;
  const project = getProject(slug);
  if (!project) notFound();

  const index = projects.findIndex((item) => item.slug === project.slug);
  const prev =
    projects[(index - 1 + projects.length) % projects.length] ?? project;
  const next = projects[(index + 1) % projects.length] ?? project;

  return (
    <div className="hub-page hub-case">
      <Link className="hub-back-link" href="/projects">
        <ArrowLeft size={15} aria-hidden="true" />
        项目
      </Link>

      <header className="hub-case-hero">
        <div className="hub-case-hero-main">
          <p className="hub-section-kicker">PROJECT</p>
          <h1>{project.title}</h1>
          <p className="hub-case-lead">{project.subtitle}</p>
          <p className="hub-case-summary">{project.summary}</p>
        </div>
        <dl className="hub-case-meta">
          <div>
            <dt>状态</dt>
            <dd>{projectStatusLabels[project.status]}</dd>
          </div>
          {project.version ? (
            <div>
              <dt>版本</dt>
              <dd>{project.version}</dd>
            </div>
          ) : null}
          {project.license ? (
            <div>
              <dt>许可证</dt>
              <dd>{project.license}</dd>
            </div>
          ) : null}
          {project.kind ? (
            <div>
              <dt>类型</dt>
              <dd>{project.kind}</dd>
            </div>
          ) : null}
          {project.tags?.length ? (
            <div>
              <dt>标签</dt>
              <dd>{project.tags.join(" / ")}</dd>
            </div>
          ) : null}
          <div>
            <dt>技术栈</dt>
            <dd>{project.stack.join(" / ")}</dd>
          </div>
        </dl>
      </header>

      <section
        className="hub-section hub-case-section"
        aria-labelledby="overview-title"
      >
        <h2 className="hub-section-title hub-case-title" id="overview-title">
          <span className="hub-case-index">01</span>
          概览
        </h2>
        <div className="hub-case-prose">
          {project.overview.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
        {project.screenshots.length > 0 ? (
          <div className="hub-shots hub-case-shots">
            {project.screenshots.map((screenshot) => (
              <figure className="hub-shot" key={screenshot.src}>
                <Image
                  src={screenshot.src}
                  alt={screenshot.alt}
                  width={1296}
                  height={837}
                  unoptimized
                  loading="lazy"
                />
                <figcaption>{screenshot.caption}</figcaption>
              </figure>
            ))}
          </div>
        ) : null}
      </section>

      <section
        className="hub-section hub-case-section"
        aria-labelledby="features-title"
      >
        <h2 className="hub-section-title hub-case-title" id="features-title">
          <span className="hub-case-index">02</span>
          功能
        </h2>
        <ul className="hub-case-features">
          {project.highlights.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      <section
        className="hub-section hub-case-section"
        aria-labelledby="tech-title"
      >
        <h2 className="hub-section-title hub-case-title" id="tech-title">
          <span className="hub-case-index">03</span>
          技术
        </h2>
        <ul className="hub-case-notes">
          {project.architecture.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      <section
        className="hub-section hub-case-section"
        aria-labelledby="status-title"
      >
        <h2 className="hub-section-title hub-case-title" id="status-title">
          <span className="hub-case-index">04</span>
          状态与链接
        </h2>
        <ul className="hub-case-progress">
          {project.progress.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <div className="hub-case-links">
          {project.repoUrl ? (
            <a
              className="hub-text-link"
              href={project.repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${project.title} GitHub（在新窗口打开）`}
            >
              <GitHubIcon size={16} aria-hidden="true" />
              GitHub
            </a>
          ) : (
            <span className="hub-text-muted">
              <GitHubIcon size={16} aria-hidden="true" />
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
              <Play size={16} aria-hidden="true" />
              在线体验
            </a>
          ) : (
            <span className="hub-text-muted">
              <Play size={16} aria-hidden="true" />
              {project.demoLabel ?? "在线体验待开放"}
            </span>
          )}
        </div>
      </section>

      <nav className="hub-case-pager" aria-label="项目导航">
        <Link
          className="hub-case-pager-link"
          href={`/projects/${prev.slug}`}
          aria-label={`上一个 ${prev.title}`}
        >
          <span className="hub-case-pager-label">
            <ArrowLeft size={13} aria-hidden="true" />
            上一个
          </span>
          <strong>{prev.title}</strong>
        </Link>
        <Link
          className="hub-case-pager-link hub-case-pager-link--next"
          href={`/projects/${next.slug}`}
          aria-label={`下一个 ${next.title}`}
        >
          <span className="hub-case-pager-label">
            下一个
            <ArrowRight size={13} aria-hidden="true" />
          </span>
          <strong>{next.title}</strong>
        </Link>
      </nav>
    </div>
  );
}
