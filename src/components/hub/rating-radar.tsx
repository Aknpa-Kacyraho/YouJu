import { gameRatingKeys, type GameRatings } from "@/content/games";

interface RatingRadarProps {
  title: string;
  ratings: GameRatings;
  size?: number;
  compact?: boolean;
}

const RADIUS = 72;
const LABEL_RADIUS = 92;
const RINGS = 5;

function pointAt(index: number, radius: number): [number, number] {
  const angle = ((-90 + index * 45) * Math.PI) / 180;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
}

function polygon(radius: number): string {
  return gameRatingKeys
    .map((_, index) => pointAt(index, radius).join(","))
    .join(" ");
}

export function RatingRadar({
  title,
  ratings,
  size = 260,
  compact = false,
}: RatingRadarProps) {
  const values = gameRatingKeys.map(({ key }) => ratings[key]);
  const complete = values.every((value) => typeof value === "number");

  return (
    <svg
      className={`hub-radar${compact ? " hub-radar--compact" : ""}`}
      width={size}
      height={size}
      viewBox="-100 -100 200 200"
      role="img"
      aria-label={
        complete
          ? `${title} 评分雷达图：${gameRatingKeys
              .map(({ key, label }) => `${label} ${ratings[key]} 分`)
              .join("，")}`
          : `${title} 评分雷达图，评分待填写`
      }
    >
      {Array.from({ length: RINGS }, (_, ring) => {
        const radius = (RADIUS * (ring + 1)) / RINGS;
        return (
          <polygon
            key={ring}
            className="hub-radar-grid"
            points={polygon(radius)}
          />
        );
      })}

      {gameRatingKeys.map((_, index) => {
        const [x, y] = pointAt(index, RADIUS);
        return (
          <line
            key={index}
            className="hub-radar-axis"
            x1="0"
            y1="0"
            x2={x}
            y2={y}
          />
        );
      })}

      {complete ? (
        <>
          <polygon
            className="hub-radar-fill"
            points={gameRatingKeys
              .map(({ key }, index) => {
                const score = Math.max(0, Math.min(10, ratings[key] ?? 0));
                return pointAt(index, (RADIUS * score) / 10).join(",");
              })
              .join(" ")}
          />
          {gameRatingKeys.map(({ key }, index) => {
            const score = Math.max(0, Math.min(10, ratings[key] ?? 0));
            const [x, y] = pointAt(index, (RADIUS * score) / 10);
            return (
              <circle
                key={key}
                className="hub-radar-dot"
                cx={x}
                cy={y}
                r="2.2"
              />
            );
          })}
        </>
      ) : (
        <text className="hub-radar-empty" x="0" y="2" textAnchor="middle">
          待评分
        </text>
      )}

      {gameRatingKeys.map(({ key, label }, index) => {
        const [x, y] = pointAt(index, LABEL_RADIUS);
        const anchor =
          x > 18 ? "start" : x < -18 ? "end" : "middle";
        return (
          <text
            key={key}
            className="hub-radar-label"
            x={x}
            y={y}
            textAnchor={anchor}
            dominantBaseline="middle"
          >
            {label}
          </text>
        );
      })}
    </svg>
  );
}
