import { useEffect, useState, useSyncExternalStore } from "react";
import { motion, useReducedMotion } from "motion/react";
import graph from "../demo/graph.json";
import { layerColor } from "./colors";

const narrowQuery = "(max-width: 640px)";
const useNarrow = () =>
  useSyncExternalStore(
    (cb) => { const m = matchMedia(narrowQuery); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => matchMedia(narrowQuery).matches,
  );

// Fixed "random" positions, so the tangle looks the same on every visit.
const scatter = (i: number) => ({ x: ((i * 73 + 29) % 97) / 97, y: ((i * 41 + 11) % 89) / 89 });

export default function HeroMap() {
  const narrow = useNarrow();
  const reduce = useReducedMotion();
  const [mapped, setMapped] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  useEffect(() => { const t = setTimeout(() => setMapped(true), reduce ? 0 : 1600); return () => clearTimeout(t); }, [reduce]);

  const W = narrow ? 360 : 1100, H = narrow ? 530 : 322, CW = narrow ? 156 : 190, CH = 34;
  const cols = narrow ? 2 : 4;
  const colW = W / cols;
  const pos = new Map<string, { x: number; y: number; layer: number }>();
  graph.layers.forEach((l, li) => {
    l.nodeIds.forEach((id, k) => {
      const i = graph.nodes.findIndex((n) => n.id === id);
      const s = scatter(i);
      pos.set(id, mapped
        ? { x: (li % cols) * colW + (colW - CW) / 2, y: (narrow ? Math.floor(li / 2) * 265 : 0) + 58 + k * (narrow ? 48 : 62), layer: li }
        : { x: s.x * (W - CW), y: s.y * (H - CH), layer: li });
    });
  });
  const linked = (id: string) => id === hover || graph.edges.some((e) => (e.source === hover && e.target === id) || (e.target === hover && e.source === id));
  const spring = { type: "spring", stiffness: 60, damping: 15 } as const;
  const focused = graph.nodes.find((n) => n.id === hover);

  return (
    <figure className="rounded-3xl border border-line bg-sheet p-3 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="seg" role="group" aria-label="Layout">
          <button aria-pressed={!mapped} onClick={() => setMapped(false)}>As files</button>
          <button aria-pressed={mapped} onClick={() => setMapped(true)}>As a map</button>
        </div>
        <p className="text-sm text-soft min-h-5" aria-live="polite">
          {focused ? focused.summary : "Point at a file to see what it does."}
        </p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="group" aria-label="Sample project shown as scattered files or as layers">
        {mapped && graph.layers.map((l, li) => (
          <motion.g key={l.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}>
            <rect x={(li % cols) * colW + 6} y={(narrow ? Math.floor(li / 2) * 265 : 0) + 6} width={colW - 12} height={narrow ? 253 : H - 12} rx="14" fill={layerColor(li)} fillOpacity="0.07" stroke={layerColor(li)} strokeOpacity="0.45" />
            <text x={(li % cols) * colW + 20} y={(narrow ? Math.floor(li / 2) * 265 : 0) + 34} fill={layerColor(li)} fontSize="15" fontWeight="600">{l.name}</text>
          </motion.g>
        ))}
        {graph.edges.map((e) => {
          const a = pos.get(e.source)!, b = pos.get(e.target)!;
          const on = hover !== null && (e.source === hover || e.target === hover);
          return (
            <motion.line key={e.source + e.target} initial={false}
              animate={{ x1: a.x + CW / 2, y1: a.y + CH / 2, x2: b.x + CW / 2, y2: b.y + CH / 2 }} transition={spring}
              stroke={on ? "#f4eee4" : "#8a765a"} strokeWidth={on ? 2 : 1} strokeOpacity={hover && !on ? 0.1 : 0.55} />
          );
        })}
        {graph.nodes.map((n) => {
          const p = pos.get(n.id)!;
          return (
            <motion.g key={n.id} initial={false} animate={{ x: p.x, y: p.y, opacity: hover && !linked(n.id) ? 0.3 : 1 }} transition={spring}
              tabIndex={0} aria-label={`${n.name}: ${n.summary}`} style={{ cursor: "pointer" }}
              onPointerEnter={() => setHover(n.id)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(n.id)} onBlur={() => setHover(null)}>
              <rect width={CW} height={CH} rx="8" fill="#252019" stroke={mapped ? layerColor(p.layer) : "#4a4033"} />
              <text x={CW / 2} y="22" textAnchor="middle" fontSize="13" fill="#f4eee4">{n.name}</text>
            </motion.g>
          );
        })}
      </svg>
    </figure>
  );
}
