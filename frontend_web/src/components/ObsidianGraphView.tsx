import { useMemo, useState } from "react";
import { Maximize2, Minimize2, RotateCcw, Sparkles } from "lucide-react";
import type { AssessmentResponse } from "../services/adminService";

type GraphData = AssessmentResponse["graph_data"];
type GraphNode = GraphData["nodes"][number];

const NODE_COLORS: Record<string, { fill: string; stroke: string; label: string }> = {
  person: { fill: "#10b981", stroke: "#34d399", label: "Applicant" },
  account: { fill: "#3b82f6", stroke: "#60a5fa", label: "Bank Account" },
  business: { fill: "#8b5cf6", stroke: "#a78bfa", label: "Business / GST" },
  device: { fill: "#f59e0b", stroke: "#fbbf24", label: "Device" },
  counterparty: { fill: "#64748b", stroke: "#94a3b8", label: "Counterparty" },
  loan: { fill: "#ec4899", stroke: "#f472b6", label: "Loan" },
  shg: { fill: "#14b8a6", stroke: "#2dd4bf", label: "SHG / Peers" },
};

function computeLayout(nodes: GraphNode[], width: number, height: number) {
  const cx = width / 2;
  const cy = height / 2;
  const pos: Record<string, { x: number; y: number }> = {};

  const personNodes = nodes.filter((n) => n.type === "person");
  const innerRing = nodes.filter((n) =>
    ["account", "business", "device", "loan", "shg"].includes(n.type),
  );
  const outerRing = nodes.filter(
    (n) => !["person", "account", "business", "device", "loan", "shg"].includes(n.type),
  );

  personNodes.forEach((n) => {
    pos[n.id] = { x: cx, y: cy };
  });

  innerRing.forEach((n, i) => {
    const angle = (2 * Math.PI * i) / Math.max(innerRing.length, 1) - Math.PI / 2;
    const rx = Math.min(width, height) * 0.25;
    pos[n.id] = { x: cx + rx * Math.cos(angle), y: cy + rx * Math.sin(angle) };
  });

  outerRing.forEach((n, i) => {
    const angle = (2 * Math.PI * i) / Math.max(outerRing.length, 1) - Math.PI / 4;
    const rx = Math.min(width, height) * 0.43;
    pos[n.id] = { x: cx + rx * Math.cos(angle), y: cy + rx * Math.sin(angle) };
  });

  return pos;
}

export function ObsidianGraphView({ graph }: { graph: GraphData }) {
  const width = 920;
  const height = 470;
  const basePos = useMemo(() => computeLayout(graph.nodes, width, height), [graph.nodes]);

  const [dragOffsets, setDragOffsets] = useState<Record<string, { dx: number; dy: number }>>({});
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(graph.nodes[0]?.id ?? null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  const getPos = (id: string) => {
    const p = basePos[id] ?? { x: width / 2, y: height / 2 };
    const d = dragOffsets[id] ?? { dx: 0, dy: 0 };
    return { x: p.x + d.dx, y: p.y + d.dy };
  };

  const focusId = hoveredId ?? selectedId;
  const connectedIds = useMemo(() => {
    if (!focusId) return new Set<string>();
    const s = new Set<string>([focusId]);
    for (const e of graph.edges) {
      if (e.source === focusId) s.add(e.target);
      if (e.target === focusId) s.add(e.source);
    }
    return s;
  }, [focusId, graph.edges]);

  const selectedNode = graph.nodes.find((n) => n.id === selectedId) ?? graph.nodes[0];
  const selectedEdges = graph.edges.filter(
    (e) => e.source === selectedNode?.id || e.target === selectedNode?.id,
  );

  return (
    <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0b1120] text-slate-100 shadow-lg">
      {/* Graph Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-5 py-3">
        <div className="flex items-center gap-2.5">
          <Sparkles size={16} className="text-emerald-400" />
          <span className="text-[13px] font-semibold tracking-tight text-white">
            Obsidian-Style Entity &amp; Transaction Knowledge Graph
          </span>
          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
            {graph.nodes.length} nodes · {graph.edges.length} edges
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
            className="rounded border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:bg-slate-800"
            title="Zoom out"
          >
            <Minimize2 size={14} />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
            className="rounded border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:bg-slate-800"
            title="Zoom in"
          >
            <Maximize2 size={14} />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setDragOffsets({});
            }}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
          >
            <RotateCcw size={12} /> Reset
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-[1fr_290px]">
        {/* Interactive SVG Canvas */}
        <div
          className="relative overflow-hidden bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:20px_20px]"
          onMouseMove={(ev) => {
            if (!draggingId) return;
            setDragOffsets((prev) => {
              const cur = prev[draggingId] ?? { dx: 0, dy: 0 };
              return {
                ...prev,
                [draggingId]: {
                  dx: cur.dx + ev.movementX / zoom,
                  dy: cur.dy + ev.movementY / zoom,
                },
              };
            });
          }}
          onMouseUp={() => setDraggingId(null)}
          onMouseLeave={() => setDraggingId(null)}
        >
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-[430px] w-full select-none"
          >
            <defs>
              <marker id="arrow-normal" viewBox="0 0 10 10" refX="18" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
              </marker>
              <marker id="arrow-fraud" viewBox="0 0 10 10" refX="18" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#f43f5e" />
              </marker>
            </defs>

            <g transform={`translate(${width / 2}, ${height / 2}) scale(${zoom}) translate(${-width / 2}, ${-height / 2})`}>
              {/* Edges */}
              {graph.edges.map((e) => {
                const p1 = getPos(e.source);
                const p2 = getPos(e.target);
                const isConnected = !focusId || (connectedIds.has(e.source) && connectedIds.has(e.target));
                const mx = (p1.x + p2.x) / 2;
                const my = (p1.y + p2.y) / 2;

                return (
                  <g key={e.id} opacity={isConnected ? 0.92 : 0.14}>
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke={e.is_fraud ? "#f43f5e" : e.kind === "owns" ? "#334155" : "#475569"}
                      strokeWidth={e.is_fraud ? 2.2 : 1.3}
                      strokeDasharray={e.kind === "cycle" ? "5 4" : undefined}
                      markerEnd={e.kind !== "owns" ? (e.is_fraud ? "url(#arrow-fraud)" : "url(#arrow-normal)") : undefined}
                    />
                    {isConnected && focusId && (e.source === focusId || e.target === focusId) && (
                      <text
                        x={mx}
                        y={my - 5}
                        textAnchor="middle"
                        className="fill-slate-300 font-mono text-[9px]"
                      >
                        {e.label}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Nodes */}
              {graph.nodes.map((n) => {
                const p = getPos(n.id);
                const palette = NODE_COLORS[n.type] ?? NODE_COLORS.counterparty;
                const isHigh = n.risk === "high";
                const fill = isHigh ? "#f43f5e" : palette.fill;
                const stroke = isHigh ? "#fda4af" : palette.stroke;
                const radius = n.type === "person" ? 16 : n.type === "account" || n.type === "business" ? 11 : 8.5;
                const active = !focusId || connectedIds.has(n.id);
                const isSelected = selectedId === n.id;

                return (
                  <g
                    key={n.id}
                    transform={`translate(${p.x}, ${p.y})`}
                    opacity={active ? 1 : 0.2}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(n.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onMouseDown={(ev) => {
                      ev.stopPropagation();
                      setSelectedId(n.id);
                      setDraggingId(n.id);
                    }}
                  >
                    {isSelected && (
                      <circle r={radius + 6} fill="none" stroke={stroke} strokeWidth={1.5} strokeOpacity={0.55} />
                    )}
                    <circle
                      r={radius}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    />
                    <text
                      y={radius + 13}
                      textAnchor="middle"
                      className="fill-slate-200 text-[10px] font-medium"
                    >
                      {n.label.length > 22 ? `${n.label.slice(0, 20)}…` : n.label}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>

          {/* Legend */}
          <div className="flex flex-wrap gap-3 border-t border-slate-800/80 bg-slate-950/60 px-4 py-2 text-[10px] text-slate-400">
            {Object.entries(NODE_COLORS).map(([k, v]) => (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full" style={{ backgroundColor: v.fill }} />
                {v.label}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5 text-rose-400">
              <span className="size-2.5 rounded-full bg-rose-500" />
              Fraud / Risk Flag
            </span>
          </div>
        </div>

        {/* Right Node Inspector Panel (Obsidian Backlinks Style) */}
        <aside className="border-t border-slate-800 bg-slate-900/70 p-4 lg:border-t-0 lg:border-l">
          <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
            Node Inspector
          </div>
          {selectedNode ? (
            <div className="mt-2">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] uppercase text-slate-300">
                  {selectedNode.type}
                </span>
                {selectedNode.risk === "high" && (
                  <span className="rounded bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
                    HIGH RISK
                  </span>
                )}
              </div>
              <h3 className="mt-2 text-[14px] font-semibold text-white">{selectedNode.label}</h3>
              {selectedNode.meta && (
                <p className="mt-1 font-mono text-[11px] text-emerald-400">{selectedNode.meta}</p>
              )}

              <div className="mt-4 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">
                Linked Edges ({selectedEdges.length})
              </div>
              <div className="mt-2 max-h-[250px] space-y-1.5 overflow-y-auto pr-1">
                {selectedEdges.map((e) => {
                  const otherId = e.source === selectedNode.id ? e.target : e.source;
                  const otherNode = graph.nodes.find((n) => n.id === otherId);
                  const dir = e.source === selectedNode.id ? "→" : "←";
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => setSelectedId(otherId)}
                      className={`w-full rounded border px-2.5 py-2 text-left text-[11px] transition ${
                        e.is_fraud
                          ? "border-rose-500/40 bg-rose-950/40 text-rose-200 hover:bg-rose-950/70"
                          : "border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700"
                      }`}
                    >
                      <div className="font-medium">
                        {dir} {otherNode?.label ?? otherId}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                        {e.kind} · {e.label}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="mt-3 text-[12px] text-slate-400">Click any node to inspect links.</p>
          )}
        </aside>
      </div>
    </div>
  );
}
