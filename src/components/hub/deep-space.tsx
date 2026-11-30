/**
 * Home-only deep space backdrop.
 *
 * Pure CSS: every layer is a static node animated with transform/opacity,
 * so this stays a Server Component and ships no JavaScript.
 */
const nearStarCount = 6;
const meteorCount = 3;

export function DeepSpace() {
  return (
    <div className="hub-deep-space" aria-hidden="true">
      <div className="hub-deep-nebula" />
      <div className="hub-deep-veil" />
      <div className="hub-deep-field hub-deep-field--far" />
      <div className="hub-deep-field hub-deep-field--mid" />
      <div className="hub-deep-near">
        {Array.from({ length: nearStarCount }, (_, index) => (
          <span key={index} />
        ))}
      </div>
      <div className="hub-deep-meteors">
        {Array.from({ length: meteorCount }, (_, index) => (
          <span key={index} />
        ))}
      </div>
    </div>
  );
}
