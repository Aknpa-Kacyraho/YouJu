import { PageIntro } from "@/components/hub/page-intro";
import { sitePageMetadata } from "@/lib/site-metadata";

export const metadata = sitePageMetadata({
  title: "用户协议",
  description: "使用 Kacyraho 个人站与游局时的基本规则。",
  path: "/terms",
});

export default function TermsPage() {
  return (
    <div className="hub-page">
      <PageIntro
        title="用户协议"
        english="Terms"
        lead="使用游局前，请先阅读这些基本规则。"
      />
      <article className="hub-section hub-prose">
        <p className="hub-prose-line">最后更新：2026-12-01</p>

        <h2>1. 服务性质</h2>
        <p>
          游局是个人开发、非商业、免费且实验性的浏览器多人游戏平台；
          不承诺可用性、数据永久保存或持续更新。
        </p>

        <h2>2. 账号与游客</h2>
        <p>
          你可以使用游客身份或邮箱账号。请妥善保管密码；不得冒用他人身份、
          共享账号或批量注册。
        </p>

        <h2>3. 房间与聊天</h2>
        <p>
          房间由房主创建和管理。禁止发布违法、骚扰、仇恨、欺诈、侵犯隐私或垃圾信息，
          禁止冒充他人。管理员可以删除消息、关闭房间或封禁账号。
        </p>

        <h2>4. 对局规则</h2>
        <p>
          对局以服务端状态为准；禁止作弊、自动化脚本、攻击服务或绕过权限。
          管理员对长期游戏的手动结算具有最终决定权；不涉及真实货币。
        </p>

        <h2>5. 用户内容</h2>
        <p>
          你保留自己发布内容的权利，并授权我们在提供服务所必需的范围内存储、
          展示和处理这些内容。你应确保拥有相应权利。
        </p>

        <h2>6. 服务变更与终止</h2>
        <p>
          我们可能调整、暂停或终止部分功能；重大变更会尽量在站内说明。
          你可以随时停止使用并请求删除账号数据。
        </p>

        <h2>7. 责任边界</h2>
        <p>
          服务按“现状”提供。因网络、设备、第三方服务或不可抗力造成的中断，
          我们不承担间接损失；法律另有规定的除外。
        </p>

        <h2>8. 适用法律</h2>
        <p>
          本协议适用中华人民共和国法律。争议优先协商解决。
        </p>

        <h2>9. 联系</h2>
        <p>
          通过 GitHub{" "}
          <a
            href="https://github.com/Aknpa-Kacyraho"
            target="_blank"
            rel="noopener noreferrer"
          >
            @Aknpa-Kacyraho
          </a>{" "}
          联系。
        </p>
      </article>
    </div>
  );
}
