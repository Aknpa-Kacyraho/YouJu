import Image from "next/image";
import { StarFlower } from "./star-flower";

/**
 * The four orbit nodes mirror the four content sections. They stay decorative
 * (`aria-hidden`), but the `data-nav` hook keeps the mapping explicit for
 * future hover/focus coordination without adding client-side state.
 */
const orbitNodes = [
  { id: "projects", x: -7.9, y: 27.6, size: 14, delay: "0s" },
  { id: "games", x: 107.9, y: 27.6, size: 11, delay: "-1.5s" },
  { id: "music", x: 107.9, y: 61, size: 13, delay: "-3s" },
  { id: "journal", x: -7.9, y: 61, size: 9, delay: "-4.5s" },
];

export function HeroStage() {
  return (
    <div className="hub-hero-stage">
      <div className="hub-hero-halo" aria-hidden="true" />
      <svg
        className="hub-hero-orbit"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient
            id="hub-tether-fade"
            x1="28.9"
            y1="21"
            x2="4.7"
            y2="28.4"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="rgb(232 228 255)" stopOpacity="0.8" />
            <stop offset="0.55" stopColor="rgb(186 178 255)" stopOpacity="0.38" />
            <stop offset="1" stopColor="rgb(145 132 255)" stopOpacity="0.12" />
          </linearGradient>
        </defs>
        <path
          className="hub-hero-orbit-ring"
          d="M4.7 28.4A50 44 0 0 1 95.3 28.4"
          vectorEffect="non-scaling-stroke"
        />
        <path
          className="hub-hero-orbit-ring"
          d="M95.3 65.6A50 44 0 0 1 4.7 65.6"
          vectorEffect="non-scaling-stroke"
        />
        <ellipse
          className="hub-hero-orbit-ring hub-hero-orbit-ring--inner"
          cx="50"
          cy="47"
          rx="39"
          ry="34"
          vectorEffect="non-scaling-stroke"
        />
        <path
          className="hub-hero-tether-glow"
          d="M29.7 13C26 6.5 10 14.5 4.7 28.4"
          vectorEffect="non-scaling-stroke"
        />
        <path
          className="hub-hero-tether"
          d="M29.7 13C26 6.5 10 14.5 4.7 28.4"
          vectorEffect="non-scaling-stroke"
        />
        <path
          className="hub-hero-tether-pulse"
          d="M29.7 13C26 6.5 10 14.5 4.7 28.4"
          pathLength={1}
          vectorEffect="non-scaling-stroke"
        />
        <circle
          className="hub-hero-tether-origin"
          cx="29.7"
          cy="13"
          r="1.2"
        />
      </svg>
      <div className="hub-hero-nodes" aria-hidden="true">
        {orbitNodes.map((node) => (
          <span
            key={node.id}
            className={`hub-hero-node hub-hero-node--${node.id}`}
            data-nav={node.id}
            style={{ left: `${node.x}%`, top: `${node.y}%` }}
          >
            <span
              className="hub-hero-node-pulse"
              style={{ animationDelay: node.delay }}
            >
              <StarFlower size={node.size} />
            </span>
          </span>
        ))}
      </div>
      <Image
        src="/hub/art/m-archivist-v4.webp"
        alt="M，星庭守望者，原创角色插画"
        width={832}
        height={1248}
        priority
        unoptimized
        sizes="(max-width: 640px) 270px, (max-width: 900px) 300px, 360px"
        className="hub-hero-character"
      />
      <div className="hub-hero-dust" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <p className="hub-hero-caption">M · 星庭守望者</p>
    </div>
  );
}
