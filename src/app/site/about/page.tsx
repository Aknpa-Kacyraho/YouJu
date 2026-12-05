import { SocialLinks } from "@/components/hub/social-links";
import { icp, police } from "@/content/legal";
import { sitePageMetadata } from "@/lib/site-metadata";

export const metadata = sitePageMetadata({
  title: "About",
  description: "关于 Kacyraho 与这个个人空间。",
  path: "/about",
});

export default function AboutPage() {
  return (
    <div className="hub-page hub-about-page">
      <header className="hub-about-head">
        <p className="hub-section-kicker">ABOUT</p>
        <h1>关于</h1>
        <p className="hub-page-en">A little context.</p>
        <p className="hub-about-lead">
          Kacyraho。做游局，也做一些本地工具和游戏插件。
        </p>
      </header>

      <div className="hub-about-grid">
        <aside className="hub-about-aside" aria-label="简介">
          <p className="hub-about-name">Kacyraho</p>
          <p className="hub-about-tagline">A little space of my own.</p>
        </aside>
        <div className="hub-about-body">
          <p>这里放我开发的项目、玩过的游戏、听的音乐，以及一些开发记录。</p>
          <p>
            主要做 Web 全栈与本地工具：游局是现在的长期项目，另外还有 COMSOL
            MCP、Android 阅读器 Ka小说家，以及两个 CS2 服务器插件。
          </p>
          <p>
            喜欢把复杂流程拆成能自己掌控的小工具，也喜欢做游戏和写一点东西。
          </p>

          <dl className="hub-about-facts">
            <div className="hub-about-fact">
              <dt>现在</dt>
              <dd>
                推进游局的内测与上线准备；维护 COMSOL MCP 和 Ka小说家；偶尔改
                CS2 插件。
              </dd>
            </div>
            <div className="hub-about-fact">
              <dt>常用</dt>
              <dd>
                TypeScript / Next.js / Python / Kotlin / C#。数据库常用
                SQLite，偶尔 MySQL。
              </dd>
            </div>
            <div className="hub-about-fact">
              <dt>兴趣</dt>
              <dd>游戏、音乐、ACG、绘画。</dd>
            </div>
            <div className="hub-about-fact">
              <dt>备案</dt>
              <dd>
                {icp.siteName}（ICP 备案网站名称）
                <br />
                <a
                  href={icp.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {icp.number}
                </a>
                <br />
                <a
                  href={police.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {police.number}
                </a>
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <section className="hub-section hub-about-links" aria-labelledby="about-links">
        <div className="hub-section-heading">
          <p className="hub-section-kicker">ELSEWHERE</p>
          <h2 className="hub-section-title" id="about-links">
            其他入口
          </h2>
        </div>
        <SocialLinks />
      </section>
    </div>
  );
}
