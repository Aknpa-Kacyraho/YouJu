const nearStarCount = 8;
const meteorCount = 3;
const moteCount = 10;

/**
 * Site-wide fixed atmosphere. Pure CSS: no JavaScript, no image requests.
 * Rendered once in the site layout, behind every page.
 */
export function SiteAtmosphere() {
  return (
    <div className="hub-atmosphere" aria-hidden="true">
      <div className="hub-atmosphere-nebula" />
      <div className="hub-atmosphere-aurora" />
      <div className="hub-atmosphere-veil" />
      <div className="hub-atmosphere-field hub-atmosphere-field--far" />
      <div className="hub-atmosphere-field hub-atmosphere-field--mid" />
      <div className="hub-atmosphere-near">
        {Array.from({ length: nearStarCount }, (_, index) => (
          <span key={index} />
        ))}
      </div>
      <div className="hub-atmosphere-motes">
        {Array.from({ length: moteCount }, (_, index) => (
          <span key={index} />
        ))}
      </div>
      <div className="hub-atmosphere-meteors">
        {Array.from({ length: meteorCount }, (_, index) => (
          <span key={index} />
        ))}
      </div>
      <div className="hub-atmosphere-grain" />
    </div>
  );
}
