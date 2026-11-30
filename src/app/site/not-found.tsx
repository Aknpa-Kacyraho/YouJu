import Link from "next/link";

export default function SiteNotFound() {
  return (
    <div className="hub-page hub-not-found">
      <p className="hub-status">404</p>
      <h1>这里没有内容。</h1>
      <p>地址可能写错了，或者这个页面还没有写。</p>
      <Link className="hub-text-link" href="/">
        回到首页
      </Link>
    </div>
  );
}
