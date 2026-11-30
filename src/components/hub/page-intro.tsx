import type { ReactNode } from "react";

interface PageIntroProps {
  title: string;
  english?: string;
  lead: string;
  children?: ReactNode;
}

export function PageIntro({ title, english, lead, children }: PageIntroProps) {
  return (
    <header className="hub-page-intro">
      <h1>{title}</h1>
      {english ? <p className="hub-page-en">{english}</p> : null}
      <p>{lead}</p>
      {children}
    </header>
  );
}
