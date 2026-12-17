import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minimize2, RotateCcw, Search, Sparkles, ZoomIn, ZoomOut } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { AssessmentResponse } from "../services/adminService";

type GraphData = AssessmentResponse["graph_data"];
type GraphNode = GraphData["nodes"][number];

interface SimNode extends GraphNode {
  x: number;
  y: number;
}

function readThemePalette() {
  const s = getComputedStyle(document.documentElement);
  const v = (name: string, fb: string) => s.getPropertyValue(name).trim() || fb;
  return {
    bg: v("--background", "#ffffff"),
    card: v("--card", "#ffffff"),
    fg: v("--foreground", "#000000"),
    mutedFg: v("--muted-foreground", "#666666"),
    border: v("--border", "#e5e7eb"),
    primary: v("--primary", "#10b981"),
    destructive: v("--destructive", "#ef4444"),
    chart1: v("--chart-1", "#10b981"),
    chart2: v("--chart-2", "#22c55e"),
    chart3: v("--chart-3", "#ef4444"),
    chart4: v("--chart-4", "#38bdf8"),
    chart5: v("--chart-5", "#f59e0b"),
  };
}

function buildPositions(nodes: GraphNode[]): Record<string, SimNode> {
  const map: Record<string, SimNode> = {};
  const core = nodes.filter((n) => ["person", "account", "business", "device", "loan", "shg"].includes(n.type));
  const cps = nodes.filter((n) => n.type === "counterparty");
  const txns = nodes.filter((n) => n.type === "transaction");

  core.forEach((n, i) => {
    if (n.type === "person") {
      map[n.id] = { ...n, x: 0, y: 0 };
    } else {
      const a = (2 * Math.PI * i) / Math.max(core.length, 1);
      map[n.id] = { ...n, x: Math.cos(a) * 145, y: Math.sin(a) * 145 };
    }
  });

  cps.forEach((n, i) => {
    const a = (2 * Math.PI * i) / Math.max(cps.length, 1) + 0.3;
    map[n.id] = { ...n, x: Math.cos(a) * 290, y: Math.sin(a) * 290 };
  });

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  txns.forEach((n, i) => {
    const r = 370 + Math.sqrt(i + 1) * 19;
    const a = i * goldenAngle;
    map[n.id] = { ...n, x: Math.cos(a) * r, y: Math.sin(a) * r };
  });

  return map;
}

export function ObsidianGraphView({ graph }: { graph: GraphData }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [search, setSearch] = useState("");
  const [showTxns, setShowTxns] = useState(true);
  const [fraudOnly, setFraudOnly] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(graph.nodes[0]?.id ?? null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [themeTick, setThemeTick] = useState(0);

  const [cam, setCam] = useState({ x: 0, y: 0, zoom: 0.72 });
  const dragRef = useRef<{ mode: "pan" | "node"; nodeId?: string; lastX: number; lastY: number } | null>(null);
  const [nodeOverrides, setNodeOverrides] = useState<Record<string, { x: number; y: number }>>({});

  // Re-render canvas whenever .dark class toggles on <html>
  useEffect(() => {
    const obs = new MutationObserver(() => setThemeTick((t) => t + 1));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);

  const basePositions = useMemo(() => buildPositions(graph.nodes), [graph.nodes]);

  const visibleNodes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return graph.nodes.filter((n) => {
      if (!showTxns && n.type === "transaction") return false;
      if (fraudOnly && n.risk !== "high" && n.type !== "person") return false;
      if (q && n.type === "transaction" && !n.label.toLowerCase().includes(q) && !n.meta.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [graph.nodes, showTxns, fraudOnly, search]);

  const visibleNodeSet = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes]);

  const visibleEdges = useMemo(
    () => graph.edges.filter((e) => visibleNodeSet.has(e.source) && visibleNodeSet.has(e.target)),
    [graph.edges, visibleNodeSet],
  );

  const focusId = hoveredId ?? selectedId;
  const connectedIds = useMemo(() => {
    if (!focusId) return new Set<string>();
    const s = new Set<string>([focusId]);
    for (const e of visibleEdges) {
      if (e.source === focusId) s.add(e.target);
      if (e.target === focusId) s.add(e.source);
    }
    return s;
  }, [focusId, visibleEdges]);

  const getCoord = (id: string) => {
    if (nodeOverrides[id]) return nodeOverrides[id];
    const b = basePositions[id];
    return b ? { x: b.x, y: b.y } : { x: 0, y: 0 };
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pal = readThemePalette();
    const typeColor: Record<string, string> = {
      person: pal.primary,
      account: pal.chart4,
      business: pal.chart2,
      device: pal.chart5,
      loan: pal.chart3,
      shg: pal.chart1,
      counterparty: pal.chart4,
      transaction: pal.mutedFg,
    };

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = pal.card;
    ctx.fillRect(0, 0, rect.width, rect.height);

    // Dot grid using border token
    ctx.fillStyle = pal.border;
    const step = 28 * cam.zoom;
    if (step > 8) {
      const ox = ((rect.width / 2 + cam.x * cam.zoom) % step + step) % step;
      const oy = ((rect.height / 2 + cam.y * cam.zoom) % step + step) % step;
      for (let gx = ox; gx < rect.width; gx += step) {
        for (let gy = oy; gy < rect.height; gy += step) {
          ctx.fillRect(gx, gy, 1.4, 1.4);
        }
      }
    }

    ctx.save();
    ctx.translate(rect.width / 2, rect.height / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(cam.x, cam.y);

    for (const e of visibleEdges) {
      const p1 = getCoord(e.source);
      const p2 = getCoord(e.target);
      const active = !focusId || (connectedIds.has(e.source) && connectedIds.has(e.target));
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      if (e.kind === "cycle") ctx.setLineDash([6, 4]);
      else ctx.setLineDash([]);
      ctx.globalAlpha = active ? (e.is_fraud ? 0.9 : 0.45) : 0.1;
      ctx.strokeStyle = e.is_fraud ? pal.destructive : pal.mutedFg;
      ctx.lineWidth = e.is_fraud ? 2 : 0.9;
      ctx.stroke();
    }
    ctx.setLineDash([]);

    const q = search.trim().toLowerCase();
    for (const n of visibleNodes) {
      const p = getCoord(n.id);
      const active = !focusId || connectedIds.has(n.id);
      const isSelected = n.id === selectedId;
      const isSearchHit = q && n.label.toLowerCase().includes(q);
      const r =
        n.type === "person" ? 16 :
        n.type === "account" || n.type === "business" ? 10 :
        n.type === "transaction" ? 4.2 : 7.5;

      ctx.globalAlpha = active ? 1 : 0.16;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = n.risk === "high" ? pal.destructive : (typeColor[n.type] ?? pal.mutedFg);
      ctx.fill();

      if (isSelected || isSearchHit) {
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = pal.fg;
        ctx.stroke();
      }

      if (n.type !== "transaction" || cam.zoom > 1.25 || n.id === hoveredId || isSelected) {
        ctx.font = n.type === "person" ? "600 12px var(--font-sans)" : "500 10px var(--font-sans)";
        ctx.fillStyle = pal.fg;
        ctx.textAlign = "center";
        const lbl = n.label.length > 24 ? `${n.label.slice(0, 22)}…` : n.label;
        ctx.fillText(lbl, p.x, p.y + r + 12);
      }
    }
    ctx.restore();
  }, [visibleNodes, visibleEdges, cam, focusId, connectedIds, selectedId, hoveredId, nodeOverrides, search, expanded, themeTick]);

  function screenToWorld(clientX: number, clientY: number) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - rect.width / 2) / cam.zoom - cam.x,
      y: (clientY - rect.top - rect.height / 2) / cam.zoom - cam.y,
    };
  }

  function findNodeAt(wx: number, wy: number): GraphNode | null {
    for (let i = visibleNodes.length - 1; i >= 0; i--) {
      const n = visibleNodes[i];
      const p = getCoord(n.id);
      const hitR = (n.type === "transaction" ? 7 : 15) / Math.min(cam.zoom, 1.2);
      if (Math.hypot(wx - p.x, wy - p.y) <= hitR) return n;
    }
    return null;
  }

  const selectedNode = graph.nodes.find((n) => n.id === selectedId) ?? graph.nodes[0];
  const selectedEdges = graph.edges.filter(
    (e) => e.source === selectedNode?.id || e.target === selectedNode?.id,
  );

  return (
    <Card className="overflow-hidden border-border bg-card text-card-foreground">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Sparkles className="size-4 text-primary" />
          <span className="text-sm font-semibold">Obsidian Entity &amp; Transaction Graph</span>
          <Badge variant="secondary" className="font-mono text-[10px]">
            {visibleNodes.length} / {graph.nodes.length} nodes · {visibleEdges.length} edges
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-44">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter nodes..."
              className="h-8 pl-8 text-xs"
            />
          </div>
          <Button size="sm" variant={showTxns ? "default" : "outline"} onClick={() => setShowTxns((v) => !v)} className="h-8 text-xs">
            {showTxns ? "All Txn Nodes On" : "Summary Only"}
          </Button>
          <Button size="sm" variant={fraudOnly ? "destructive" : "outline"} onClick={() => setFraudOnly((v) => !v)} className="h-8 text-xs">
            Fraud Only
          </Button>
          <Button size="icon" variant="outline" className="size-8" onClick={() => setCam((c) => ({ ...c, zoom: Math.min(3, c.zoom * 1.25) }))}>
            <ZoomIn className="size-3.5" />
          </Button>
          <Button size="icon" variant="outline" className="size-8" onClick={() => setCam((c) => ({ ...c, zoom: Math.max(0.25, c.zoom * 0.8) }))}>
            <ZoomOut className="size-3.5" />
          </Button>
          <Button size="icon" variant="outline" className="size-8" onClick={() => { setCam({ x: 0, y: 0, zoom: 0.72 }); setNodeOverrides({}); }}>
            <RotateCcw className="size-3.5" />
          </Button>
          <Button size="icon" variant="outline" className="size-8" onClick={() => setExpanded((e) => !e)}>
            {expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </Button>
        </div>
      </div>

      <div className="grid lg:grid-cols-[1fr_290px]">
        <div className="relative">
          <canvas
            ref={canvasRef}
            className={`w-full cursor-grab active:cursor-grabbing ${expanded ? "h-[78vh]" : "h-[520px]"}`}
            onWheel={(e) => {
              e.preventDefault();
              const factor = e.deltaY < 0 ? 1.12 : 0.89;
              setCam((c) => ({ ...c, zoom: Math.max(0.2, Math.min(3.5, c.zoom * factor)) }));
            }}
            onMouseDown={(e) => {
              const w = screenToWorld(e.clientX, e.clientY);
              const hit = findNodeAt(w.x, w.y);
              if (hit) {
                setSelectedId(hit.id);
                dragRef.current = { mode: "node", nodeId: hit.id, lastX: e.clientX, lastY: e.clientY };
              } else {
                dragRef.current = { mode: "pan", lastX: e.clientX, lastY: e.clientY };
              }
            }}
            onMouseMove={(e) => {
              const d = dragRef.current;
              if (d) {
                const dx = (e.clientX - d.lastX) / cam.zoom;
                const dy = (e.clientY - d.lastY) / cam.zoom;
                d.lastX = e.clientX;
                d.lastY = e.clientY;
                if (d.mode === "pan") setCam((c) => ({ ...c, x: c.x + dx, y: c.y + dy }));
                else if (d.nodeId) {
                  const cur = getCoord(d.nodeId);
                  setNodeOverrides((prev) => ({ ...prev, [d.nodeId!]: { x: cur.x + dx, y: cur.y + dy } }));
                }
                return;
              }
              const w = screenToWorld(e.clientX, e.clientY);
              setHoveredId(findNodeAt(w.x, w.y)?.id ?? null);
            }}
            onMouseUp={() => { dragRef.current = null; }}
            onMouseLeave={() => { dragRef.current = null; setHoveredId(null); }}
          />
          <div className="flex flex-wrap gap-3 border-t border-border bg-muted/40 px-4 py-2 text-[10px] text-muted-foreground">
            <span><span className="mr-1 inline-block size-2 rounded-full bg-primary" />Applicant</span>
            <span><span className="mr-1 inline-block size-2 rounded-full bg-[var(--chart-4)]" />Account / Counterparty</span>
            <span><span className="mr-1 inline-block size-2 rounded-full bg-[var(--chart-2)]" />Business</span>
            <span><span className="mr-1 inline-block size-2 rounded-full bg-muted-foreground" />Transaction</span>
            <span className="text-destructive"><span className="mr-1 inline-block size-2 rounded-full bg-destructive" />Fraud / Risk Flag</span>
          </div>
        </div>

        <aside className="border-t border-border bg-muted/20 p-4 lg:border-t-0 lg:border-l">
          <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Node Inspector</div>
          {selectedNode && (
            <div className="mt-2">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="outline" className="font-mono text-[10px] uppercase">{selectedNode.type}</Badge>
                {selectedNode.risk === "high" && <Badge variant="destructive" className="font-mono text-[10px]">HIGH RISK</Badge>}
              </div>
              <h3 className="mt-2 text-sm font-semibold">{selectedNode.label}</h3>
              {selectedNode.meta && <p className="mt-1 font-mono text-xs text-accent-foreground">{selectedNode.meta}</p>}

              <div className="mt-4 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                Linked Edges ({selectedEdges.length})
              </div>
              <div className="mt-2 max-h-[340px] space-y-1.5 overflow-y-auto pr-1">
                {selectedEdges.slice(0, 60).map((e) => {
                  const otherId = e.source === selectedNode.id ? e.target : e.source;
                  const otherNode = graph.nodes.find((n) => n.id === otherId);
                  const dir = e.source === selectedNode.id ? "→" : "←";
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => setSelectedId(otherId)}
                      className={`w-full rounded-md border px-2.5 py-2 text-left text-xs transition ${
                        e.is_fraud
                          ? "border-destructive/50 bg-destructive/10 text-destructive"
                          : "border-border bg-card text-card-foreground hover:bg-accent"
                      }`}
                    >
                      <div className="truncate font-medium">{dir} {otherNode?.label ?? otherId}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">{e.kind} · {e.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </aside>
      </div>
    </Card>
  );
}
