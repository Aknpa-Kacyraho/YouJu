type StarTone = "bright" | "small" | "dim" | "dim-glow";

const stars: Array<{ top: string; left: string; tone: StarTone }> = [
  { top: "14%", left: "6%", tone: "bright" },
  { top: "24%", left: "46%", tone: "dim" },
  { top: "12%", left: "78%", tone: "small" },
  { top: "48%", left: "4%", tone: "dim" },
  { top: "62%", left: "88%", tone: "dim" },
  { top: "74%", left: "58%", tone: "bright" },
  { top: "82%", left: "30%", tone: "dim" },
  { top: "8%", left: "86%", tone: "dim-glow" },
  { top: "36%", left: "92%", tone: "dim-glow" },
  { top: "68%", left: "72%", tone: "dim" },
];

export function HeroStars() {
  return (
    <div className="hub-hero-stars" aria-hidden="true">
      {stars.map((star) => (
        <span
          className={`hub-star hub-star--${star.tone}`}
          key={`${star.top}-${star.left}`}
          style={{ top: star.top, left: star.left }}
        />
      ))}
    </div>
  );
}
