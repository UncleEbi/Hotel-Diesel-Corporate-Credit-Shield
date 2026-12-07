import { useEffect, useState } from "react";
import { DEMO } from "../lib/seed";

const NODES = [
  { x: 72, y: 152, label: "Yenagoa", sub: "Riverside Court", you: true },
  { x: 168, y: 92, label: "Port Harcourt", sub: "GRA pilot", you: false },
  { x: 236, y: 148, label: "Bonny", sub: "Serviced flats", you: false },
  { x: 44, y: 74, label: "Sagbama", sub: "Event centre", you: false },
];

/**
 * Small schematic of the Niger Delta pilot cluster. Deliberately
 * diagrammatic rather than a real map — it shows the rollout plan.
 */
export function DemoMap() {
  const [pulse, setPulse] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setPulse((p) => (p + 1) % 2), 2600);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div style={{ marginTop: 22 }}>
      <div className="section-rule" style={{ borderBottomColor: "var(--rule-strong)", paddingBottom: 6 }}>
        <h2 style={{ fontSize: 15 }}>Pilot cluster</h2>
        <span className="aside tiny">Niger Delta · Phase 1</span>
      </div>
      <svg viewBox="0 0 300 200" width="100%" role="img" style={{ height: "auto", display: "block" }} aria-label="Schematic of pilot properties in Yenagoa, Port Harcourt, Bonny and Sagbama">
        <path
          d="M16 56 C 60 48, 90 96, 132 108 S 214 118, 286 104"
          fill="none"
          stroke="#c4cabc"
          strokeWidth="1.4"
          strokeDasharray="3 4"
        />
        <path
          d="M132 108 C 150 130, 176 150, 208 168"
          fill="none"
          stroke="#c4cabc"
          strokeWidth="1.4"
          strokeDasharray="3 4"
        />
        {NODES.map((n) => (
          <g key={n.label}>
            {n.you && (
              <circle
                cx={n.x}
                cy={n.y}
                r={16}
                fill="none"
                stroke="#1f5a47"
                strokeWidth="1"
                opacity={pulse ? 0.55 : 0.2}
                style={{ transition: "opacity 1.2s ease" }}
              />
            )}
            <circle cx={n.x} cy={n.y} r={n.you ? 6 : 4.5} fill={n.you ? "#174337" : "#9aa894"} />
            <text
              x={n.x}
              y={n.y + (n.y > 120 ? -14 : 20)}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight={n.you ? 700 : 500}
              fill={n.you ? "#15211c" : "#68745f"}
              fontFamily="Familjen Grotesk Variable, sans-serif"
            >
              {n.label}
            </text>
            <text
              x={n.x}
              y={n.y + (n.y > 120 ? -4 : 31)}
              textAnchor="middle"
              fontSize="8.5"
              fill="#8a9484"
              fontFamily="Familjen Grotesk Variable, sans-serif"
            >
              {n.sub}
            </text>
          </g>
        ))}
      </svg>
      <p className="tiny muted" style={{ marginTop: 4 }}>
        One property live in this demo ({DEMO.propertyId.slice(0, 8)}…). Every table is scoped by{" "}
        <span className="mono">property_id</span>, so the next site is a row, not a rewrite.
      </p>
    </div>
  );
}
