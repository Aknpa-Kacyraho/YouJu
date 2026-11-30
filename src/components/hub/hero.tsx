import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { siteConfig } from "@/content/site";
import { HeroStage } from "./hero-stage";
import { HeroStars } from "./hero-stars";

const focusAreas = ["Web 全栈", "本地工具", "CS2 插件", "Android"];

export function Hero() {
  return (
    <section className="hub-hero">
      <div className="hub-hero-scene" aria-hidden="true">
        <Image
          src="/hub/art/garden-night.webp"
          alt=""
          width={1600}
          height={900}
          loading="lazy"
          unoptimized
          sizes="100vw"
          className="hub-hero-scene-image"
        />
      </div>
      <HeroStars />
      <div className="hub-hero-copy">
        <p className="hub-hero-eyebrow">KACYRAHO / PERSONAL SPACE</p>
        <h1 className="hub-hero-title">
          Kacyra{" "}
          <span className="hub-hero-break">Garden M</span>
        </h1>
        <p className="hub-hero-tagline">{siteConfig.tagline}</p>
        <p className="hub-hero-note">项目、游戏、音乐，和一些开发记录。</p>
        <div className="hub-hero-actions">
          <Link className="hub-hero-cta" href="/projects">
            查看项目
            <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
          <Link className="hub-text-link hub-hero-secondary" href="/about">
            关于
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
        <p className="hub-now">最近在做：游局 · COMSOL MCP</p>
      </div>
      <div className="hub-hero-visual">
        <HeroStage />
      </div>
      <ul className="hub-hero-focus" aria-label="关注方向">
        {focusAreas.map((area) => (
          <li key={area}>{area}</li>
        ))}
      </ul>
    </section>
  );
}
