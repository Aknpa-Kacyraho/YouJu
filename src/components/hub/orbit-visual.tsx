const nodes = [
  { label: "Projects", className: "hub-orbit-node--projects" },
  { label: "Games", className: "hub-orbit-node--games" },
  { label: "Music", className: "hub-orbit-node--music" },
  { label: "Changelog", className: "hub-orbit-node--journal" },
];

export function OrbitVisual() {
  return (
    <div className="hub-orbit" aria-hidden="true">
      <div className="hub-orbit-ring hub-orbit-ring--outer" />
      <div className="hub-orbit-ring hub-orbit-ring--inner" />
      <div className="hub-orbit-core">K</div>
      {nodes.map((node) => (
        <span className={`hub-orbit-node ${node.className}`} key={node.label}>
          {node.label}
        </span>
      ))}
    </div>
  );
}
