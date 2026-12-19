import L from "leaflet";
import { useEffect, useRef } from "react";
import { availableBeds } from "@/domain/capacity";
import type { Facility, Transfer } from "@/domain/types";

const STATUS_COLOR: Record<Facility["operationalStatus"], string> = {
  OPERATIONAL: "var(--ok)",
  LIMITED: "var(--warn)",
  FULL: "var(--warn)",
  TEMPORARILY_CLOSED: "var(--danger)",
  UNDER_MAINTENANCE: "var(--danger)",
};

export interface NetworkMapProps {
  facilities: Facility[];
  transfers: Transfer[];
  shortages: Record<string, number>;
  incidents: Record<string, number>;
  selectedId: string | null;
  onSelect: (facilityId: string) => void;
}

/** Leaflet + OpenStreetMap. Browser-only: load it with React.lazy. */
export default function NetworkMap({ facilities, transfers, shortages, incidents, selectedId, onSelect }: NetworkMapProps) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const select = useRef(onSelect);
  select.current = onSelect;

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: true, scrollWheelZoom: false, attributionControl: true });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
  }, []);

  // Fit once per set of facilities.
  const fitKey = facilities.map((f) => f.facilityId).join(",");
  useEffect(() => {
    if (!map.current || !facilities.length) return;
    map.current.fitBounds(L.latLngBounds(facilities.map((f) => [f.lat, f.lng] as [number, number])), { padding: [48, 48], maxZoom: 13 });
  }, [fitKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const g = layer.current;
    if (!g) return;
    g.clearLayers();
    const byId = new Map(facilities.map((f) => [f.facilityId, f]));
    for (const t of transfers) {
      const a = byId.get(t.sourceFacilityId);
      const b = byId.get(t.destinationFacilityId);
      if (!a || !b) continue;
      L.polyline([[a.lat, a.lng], [b.lat, b.lng]], { color: "var(--info)", weight: 2.5, opacity: 0.9, className: "hm-flow" })
        .bindTooltip(`${t.transferId} · ${t.status.replaceAll("_", " ").toLowerCase()}`, { sticky: true })
        .addTo(g);
    }
    for (const f of facilities) {
      const free = availableBeds(f.capacity);
      const size = 30 + Math.min(18, Math.round(f.capacity.total / 8));
      const color = STATUS_COLOR[f.operationalStatus];
      const short = shortages[f.facilityId] ?? 0;
      const inc = incidents[f.facilityId] ?? 0;
      const selected = f.facilityId === selectedId;
      const html = `
        <div style="position:relative;width:${size}px;height:${size}px">
          <div style="position:absolute;inset:0;border-radius:999px;background:color-mix(in oklab, ${color} 22%, var(--card));border:2px solid ${color};box-shadow:${selected ? `0 0 0 4px color-mix(in oklab, ${color} 35%, transparent),` : ""}0 4px 14px rgb(0 0 0 / .35);display:grid;place-items:center;font:600 11px var(--font-mono);color:var(--foreground)">${free}</div>
          ${short ? `<span style="position:absolute;top:-6px;right:-8px;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:var(--warn);color:var(--background);font:700 10px var(--font-sans);display:grid;place-items:center" title="Open shortages">${short}</span>` : ""}
          ${inc ? `<span style="position:absolute;bottom:-6px;right:-8px;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:var(--danger);color:var(--background);font:700 10px var(--font-sans);display:grid;place-items:center" title="Open incidents">!</span>` : ""}
        </div>`;
      L.marker([f.lat, f.lng], { icon: L.divIcon({ className: "hm-marker", html, iconSize: [size, size], iconAnchor: [size / 2, size / 2] }), keyboard: true, title: `${f.name}: ${free} places available`, alt: f.name })
        .on("click", () => select.current(f.facilityId))
        .addTo(g);
    }
  }, [facilities, transfers, shortages, incidents, selectedId]);

  return <div ref={el} className="h-full min-h-[320px] w-full rounded-[inherit]" role="application" aria-label="Network map of facilities" />;
}
