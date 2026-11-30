import { ArrowUpRight, Gamepad2, Music2 } from "lucide-react";
import { socialLinks, type SocialLink } from "@/content/site";
import { GitHubIcon } from "./brand-icons";

function SocialIcon({ id }: { id: SocialLink["id"] }) {
  if (id === "github") return <GitHubIcon size={18} />;
  if (id === "steam") return <Gamepad2 size={18} strokeWidth={1.6} />;
  return <Music2 size={18} strokeWidth={1.6} />;
}

export function SocialLinks() {
  return (
    <ul className="hub-social-list">
      {socialLinks.map((link) => {
        const content = (
          <>
            <span className={`hub-social-icon hub-social-icon--${link.accent}`} aria-hidden="true">
              <SocialIcon id={link.id} />
            </span>
            <span className="hub-social-name">{link.name}</span>
            <span className="hub-social-description">{link.description}</span>
            {link.href ? (
              <ArrowUpRight className="hub-social-arrow" size={16} aria-hidden="true" />
            ) : (
              <span className="hub-social-status">链接待配置</span>
            )}
          </>
        );

        return (
          <li key={link.id}>
            {link.href ? (
              <a
                className="hub-social-row"
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${link.name} ${link.description}（在新窗口打开）`}
              >
                {content}
              </a>
            ) : (
              <div className="hub-social-row" aria-disabled="true">
                {content}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
