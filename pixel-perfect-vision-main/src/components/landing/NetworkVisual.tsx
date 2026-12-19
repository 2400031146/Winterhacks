/** Illustrative network diagram for the landing page. Not live data. */
const NODES = [
  { id: "a", x: 110, y: 96, name: "Shelter A", free: 35, fill: 0.7, tone: "var(--ok)" },
  { id: "b", x: 430, y: 70, name: "Shelter B", free: 0, fill: 1, tone: "var(--warn)" },
  { id: "c", x: 300, y: 226, name: "Coordination", free: null, fill: 0, tone: "var(--mint)" },
  { id: "d", x: 96, y: 352, name: "Shelter C", free: 33, fill: 0.55, tone: "var(--warn)" },
  { id: "e", x: 470, y: 340, name: "Shelter D", free: 25, fill: 0.45, tone: "var(--ok)" },
] as const;
const LINKS: [string, string, boolean][] = [["a", "c", false], ["b", "c", false], ["d", "c", false], ["e", "c", false], ["a", "d", true], ["e", "b", true]];
const RESOURCES = [
  { x: 232, y: 60, label: "Blankets" }, { x: 388, y: 196, label: "Water" }, { x: 198, y: 300, label: "Hygiene kits" }, { x: 356, y: 396, label: "Mattresses" },
];

export function NetworkVisual() {
  const at = (id: string) => NODES.find((n) => n.id === id) ?? NODES[0];
  return (
    <figure className="relative mx-auto w-full max-w-[600px]">
      <svg viewBox="0 0 580 460" className="w-full" role="img" aria-label="Illustration: shelters connected through a coordination hub, with resources moving between them">
        <defs>
          <radialGradient id="hm-glow" cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="var(--mint)" stopOpacity="0.28" /><stop offset="100%" stopColor="var(--mint)" stopOpacity="0" /></radialGradient>
        </defs>
        <circle cx="300" cy="226" r="150" fill="url(#hm-glow)" />
        {LINKS.map(([from, to, transfer]) => {
          const a = at(from), b = at(to);
          const mx = (a.x + b.x) / 2 + (transfer ? (a.y < b.y ? -46 : 46) : 0), my = (a.y + b.y) / 2;
          const d = `M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}`;
          return (
            <g key={from + to}>
              <path d={d} fill="none" stroke={transfer ? "var(--ice)" : "var(--glass-border)"} strokeWidth={transfer ? 1.6 : 1.2} />
              <path d={d} fill="none" stroke={transfer ? "var(--ice)" : "var(--mint)"} strokeWidth={transfer ? 2 : 1.4} strokeOpacity={transfer ? 0.9 : 0.55} className="hm-flow" />
              {transfer && <circle r="4.5" fill="var(--ice)" className="hm-travel" style={{ offsetPath: `path("${d}")` }} />}
            </g>
          );
        })}
        {RESOURCES.map((r) => (
          <g key={r.label}>
            <rect x={r.x - 40} y={r.y - 11} width={80} height={22} rx={11} fill="var(--glass-1)" stroke="var(--glass-border)" />
            <circle cx={r.x - 28} cy={r.y} r={3} fill="var(--amber)" />
            <text x={r.x + 4} y={r.y + 3.5} textAnchor="middle" className="fill-foreground text-[10px]">{r.label}</text>
          </g>
        ))}
        {NODES.map((n) => n.free === null ? (
          <g key={n.id}>
            <circle cx={n.x} cy={n.y} r={30} fill="var(--mint)" className="hm-pulse" />
            <circle cx={n.x} cy={n.y} r={30} fill="var(--surface-raised)" stroke="var(--mint)" strokeWidth={1.5} />
            <g transform={`translate(${n.x - 16} ${n.y - 17}) scale(0.5)`} fill="none" stroke="var(--mint)" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 33 32 13l22 20" /><path d="M32 34 16 49M32 34l16 15M32 34V13M16 49h32" strokeOpacity=".55" /><circle cx="32" cy="34" r="5" fill="var(--mint)" stroke="none" />
            </g>
          </g>
        ) : (
          <g key={n.id}>
            <rect x={n.x - 62} y={n.y - 30} width={124} height={60} rx={12} fill="var(--surface-raised)" stroke="var(--glass-border)" />
            <circle cx={n.x - 46} cy={n.y - 13} r={4} fill={n.tone} />
            <text x={n.x - 36} y={n.y - 9} className="fill-foreground text-[11px] font-semibold">{n.name}</text>
            <rect x={n.x - 50} y={n.y + 2} width={100} height={5} rx={2.5} fill="var(--muted)" />
            <rect x={n.x - 50} y={n.y + 2} width={100 * n.fill} height={5} rx={2.5} fill={n.tone} fillOpacity="0.85" />
            <text x={n.x - 50} y={n.y + 21} className="fill-muted-foreground font-mono text-[9px]">{n.free === 0 ? "FULL" : `${n.free} PLACES FREE`}</text>
          </g>
        ))}
        <g>
          <circle cx={156} cy={330} r={9} fill="var(--coral)" className="hm-pulse" />
          <circle cx={156} cy={330} r={7} fill="var(--coral)" />
          <text x={156} y={333.5} textAnchor="middle" className="fill-background text-[10px] font-bold">!</text>
        </g>
      </svg>
      <figcaption className="eyebrow mt-1 text-center">Illustration — not live data</figcaption>
    </figure>
  );
}
