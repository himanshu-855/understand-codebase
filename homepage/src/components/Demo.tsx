import { useMemo, useState } from "react";
import { Background, Controls, Handle, Position, ReactFlow, ReactFlowProvider, type Edge, type Node, type NodeProps } from "@xyflow/react";
import graph from "../demo/graph.json";
import { FLOWS } from "../demo/flows";
import { layerColor } from "./colors";

type CardData = { title: string; text: string; meta: string; color: string; dim?: boolean; active?: boolean };

function Card({ data }: NodeProps<Node<CardData>>) {
  return (
    <div className="w-[230px] rounded-xl border bg-raised p-3 text-left transition-opacity" style={{ borderColor: data.active ? data.color : "#3a3228", borderLeft: `4px solid ${data.color}`, opacity: data.dim ? 0.3 : 1, boxShadow: data.active ? `0 0 0 2px ${data.color}` : undefined }}>
      <Handle type="target" position={Position.Top} />
      <div className="text-[11px]" style={{ color: data.color }}>{data.meta}</div>
      <div className="font-display text-[15px] font-semibold">{data.title}</div>
      <div className="mt-1 line-clamp-2 text-xs text-soft">{data.text}</div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}
const nodeTypes = { card: Card };

const byId = new Map(graph.nodes.map((n) => [n.id, n]));
const layerOf = (id: string) => graph.layers.findIndex((l) => l.nodeIds.includes(id));

export default function Demo() {
  const [mode, setMode] = useState<"code" | "flows">("code");
  const [layer, setLayer] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [step, setStep] = useState<number | null>(null);
  const [flow, setFlow] = useState(0);
  const [query, setQuery] = useState("");

  const tour = step === null ? null : graph.tour[step];
  const open = (id: string) => { setMode("code"); setLayer(layerOf(id)); setSelected(id); setQuery(""); };
  const goStep = (i: number) => { setStep(i); open(graph.tour[i].nodeIds[0]); };
  const reset = () => { setLayer(null); setSelected(null); setStep(null); };

  const { nodes, edges } = useMemo(() => {
    const nodes: Node<CardData>[] = [], edges: Edge[] = [];
    const link = (source: string, target: string, label?: string) =>
      edges.push({ id: source + ">" + target, source, target, label, labelStyle: { fill: "#b9ad9c", fontSize: 11 }, labelBgStyle: { fill: "#1c1814" } });

    if (mode === "flows") {
      FLOWS[flow].steps.forEach((s, i) => {
        nodes.push({ id: "s" + i, type: "card", position: { x: i * 130, y: i * 140 }, data: { title: s.title, text: s.text, meta: `Step ${i + 1}`, color: layerColor(layerOf("file:" + s.file)), active: selected === "file:" + s.file } });
        if (i) link("s" + (i - 1), "s" + i);
      });
    } else if (layer === null) {
      graph.layers.forEach((l, i) => {
        nodes.push({ id: l.id, type: "card", position: { x: i * 130, y: i * 150 }, data: { title: l.name, text: l.description, meta: `${l.nodeIds.length} files, click to open`, color: layerColor(i) } });
      });
      const counts = new Map<string, number>();
      graph.edges.forEach((e) => {
        const a = layerOf(e.source), b = layerOf(e.target);
        if (a !== b) counts.set(`${a}:${b}`, (counts.get(`${a}:${b}`) ?? 0) + 1);
      });
      counts.forEach((n, key) => { const [a, b] = key.split(":").map(Number); link(graph.layers[a].id, graph.layers[b].id, String(n)); });
    } else {
      // Rows read top to bottom: files that use this layer, the layer itself, then what it uses.
      const ids = graph.layers[layer].nodeIds;
      const uses = graph.edges.filter((e) => ids.includes(e.source) || ids.includes(e.target));
      const above = [...new Set(uses.filter((e) => !ids.includes(e.source)).map((e) => e.source))];
      const below = [...new Set(uses.filter((e) => !ids.includes(e.target)).map((e) => e.target))];
      const depth = new Map(ids.map((id) => [id, 0]));
      for (let pass = 1; pass < ids.length; pass++)
        uses.forEach((e) => { if (depth.has(e.source) && depth.has(e.target)) depth.set(e.target, Math.max(depth.get(e.target)!, Math.min(depth.get(e.source)! + 1, ids.length - 1))); });
      const levels = [...new Set(depth.values())].sort((a, b) => a - b).map((d) => ids.filter((id) => depth.get(id) === d));
      const rows = [above, ...levels, below].filter((r) => r.length);
      const isNeighbour = (id: string) => !selected || id === selected || uses.some((e) => (e.source === selected && e.target === id) || (e.target === selected && e.source === id));
      rows.forEach((row, r) => row.forEach((id, k) => {
        const n = byId.get(id)!, inside = ids.includes(id);
        nodes.push({ id, type: "card", position: { x: (k - (row.length - 1) / 2) * 260, y: r * 170 },
          data: { title: n.name, text: n.summary, meta: inside ? n.complexity : `in ${graph.layers[layerOf(id)].name}`, color: layerColor(layerOf(id)), active: id === selected, dim: !isNeighbour(id) } });
      }));
      uses.forEach((e) => link(e.source, e.target));
    }
    return { nodes, edges };
  }, [mode, layer, selected, flow]);

  const results = query.trim() ? graph.nodes.filter((n) => (n.name + " " + n.summary).toLowerCase().includes(query.trim().toLowerCase())).slice(0, 6) : [];
  const node = selected ? byId.get(selected) : null;
  const rel = (dir: "source" | "target") => graph.edges.filter((e) => e[dir] === selected).map((e) => (dir === "source" ? e.target : e.source));

  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-sheet">
      <div className="flex flex-wrap items-center gap-3 border-b border-line p-3">
        <strong className="font-display">{graph.project.name}</strong>
        <div className="seg" role="group" aria-label="View">
          <button aria-pressed={mode === "code"} onClick={() => { setMode("code"); reset(); }}>Code</button>
          <button aria-pressed={mode === "flows"} onClick={() => { setMode("flows"); reset(); }}>Business flows</button>
        </div>
        <div className="relative min-w-[200px] flex-1">
          <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && results[0]) open(results[0].id); if (e.key === "Escape") setQuery(""); }}
            aria-label="Search the demo" placeholder="Search, for example: payment" className="w-full rounded-lg border border-line bg-ink px-3 py-2 text-sm" />
          {query.trim() && (
            <ul className="absolute inset-x-0 top-full z-20 mt-1 rounded-lg border border-line bg-raised p-1 shadow-2xl">
              {results.map((r) => (<li key={r.id}><button className="w-full cursor-pointer rounded px-2 py-1.5 text-left text-sm hover:bg-ink" onClick={() => open(r.id)}>{r.name} <span className="text-soft">{r.summary}</span></button></li>))}
              {!results.length && <li className="px-2 py-1.5 text-sm text-soft">No file matches. Try “order” or “menu”.</li>}
            </ul>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-[1fr_340px]">
        <div className="relative h-[460px] lg:h-[620px]">
          <ReactFlowProvider>
            <ReactFlow key={`${mode}-${layer}-${flow}`} nodes={nodes.map((n) => ({ ...n, initialWidth: 230, initialHeight: 100 }))} edges={edges}
              fitView fitViewOptions={{ padding: { top: "64px", bottom: "24px", left: "24px", right: "24px" }, maxZoom: 1 }} nodeTypes={nodeTypes} nodesDraggable={false} zoomOnScroll={false} preventScrolling={false} minZoom={0.3}
              onNodeClick={(_, n) => {
                if (mode === "flows") setSelected("file:" + FLOWS[flow].steps[Number(n.id.slice(1))].file);
                else if (layer === null) setLayer(graph.layers.findIndex((l) => l.id === n.id));
                else setSelected(n.id);
              }}>
              <Background color="#4a4033" gap={22} />
              <Controls showInteractive={false} />
            </ReactFlow>
          </ReactFlowProvider>
          {mode === "code" && layer !== null && (
            <button onClick={reset} className="absolute left-3 top-3 cursor-pointer rounded-full border border-line bg-ink px-3 py-1.5 text-xs">All layers / <strong>{graph.layers[layer].name}</strong></button>
          )}
          {mode === "flows" && (
            <div className="seg absolute left-3 top-3">{FLOWS.map((f, i) => (<button key={f.name} aria-pressed={i === flow} onClick={() => { setFlow(i); setSelected(null); }}>{f.name}</button>))}</div>
          )}
        </div>

        <aside className="border-t border-line p-5 lg:h-[620px] lg:overflow-y-auto lg:border-l lg:border-t-0" aria-live="polite">
          {tour && step !== null ? (
            <>
              <div className="flex justify-between text-xs text-soft"><span>Tour step {step + 1} of {graph.tour.length}</span><button className="cursor-pointer" onClick={() => setStep(null)}>Exit tour</button></div>
              <div className="mt-2 h-1 rounded bg-raised"><div className="h-1 rounded bg-gold transition-all" style={{ width: `${((step + 1) / graph.tour.length) * 100}%` }} /></div>
              <h3 className="mt-4 text-xl font-semibold">{tour.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-soft">{tour.description}</p>
              <p className="mt-3 font-mono text-xs text-gold">{byId.get(tour.nodeIds[0])!.filePath}</p>
              <div className="mt-5 flex gap-2">
                <button className="btn disabled:opacity-40" disabled={step === 0} onClick={() => goStep(step - 1)}>Previous</button>
                <button className="btn btn-gold" onClick={() => (step + 1 < graph.tour.length ? goStep(step + 1) : reset())}>{step + 1 < graph.tour.length ? "Next" : "Finish"}</button>
              </div>
            </>
          ) : node ? (
            <>
              <h3 className="text-xl font-semibold">{node.name}</h3>
              <p className="font-mono text-xs text-soft">{node.filePath}</p>
              <p className="mt-3 text-sm leading-relaxed">{node.summary}</p>
              {([["Uses", rel("source")], ["Used by", rel("target")]] as const).map(([label, ids]) => ids.length > 0 && (
                <div key={label} className="mt-4">
                  <div className="text-xs text-soft">{label}</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">{ids.map((id) => (<button key={id} onClick={() => open(id)} className="cursor-pointer rounded-full border border-line px-2.5 py-1 text-xs hover:border-gold">{byId.get(id)!.name}</button>))}</div>
                </div>
              ))}
              <button className="btn mt-6 w-full" onClick={reset}>Back to overview</button>
            </>
          ) : (
            <>
              <h3 className="text-xl font-semibold">Try it</h3>
              <p className="mt-2 text-sm leading-relaxed text-soft">{graph.project.description}</p>
              <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                {([["files", graph.nodes.length], ["links", graph.edges.length], ["layers", graph.layers.length]] as const).map(([k, v]) => (
                  <div key={k} className="rounded-xl border border-line py-3"><dd className="font-display text-2xl text-gold">{v}</dd><dt className="text-xs text-soft">{k}</dt></div>
                ))}
              </dl>
              <button className="btn btn-gold mt-5 w-full" onClick={() => goStep(0)}>Start guided tour</button>
              <p className="mt-4 text-xs text-soft">Or click a layer to open it, then click a file.</p>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
