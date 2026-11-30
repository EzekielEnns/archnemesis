// The Code layer: boxes that have a sketch of their code are drawn as that code. A code block
// is much bigger than a card, so the drawing is spread out to fit them: every box keeps its
// place relative to the others (the middle of each is scaled out from the origin), and nothing
// is saved. `back` maps a drawn point to where it really is.
import type { ArrowShape } from "./model.ts";
import type { CanvasGraph, CanvasNode } from "./project.ts";

const CHAR_W = 6.65;
const LINE_H = 16;
const HEAD = 30;
const PAD = 22;
const MIN_W = 240;
const CODE_MAX_COLS = 84;
const CODE_MAX_LINES = 24;
const GAP = 44;

/** The lines drawn: tabs as two spaces, cut at CODE_MAX_LINES (the last one says how many more). */
export function codeLines(code: string): string[] {
  const all = code.replace(/\t/g, "  ").replace(/\s+$/, "").split("\n");
  if (all.length <= CODE_MAX_LINES) return all;
  return [...all.slice(0, CODE_MAX_LINES - 1), `… ${all.length - CODE_MAX_LINES + 1} more lines`];
}

/** How big a box showing this code is drawn. */
export function codeSize(code: string): { w: number; h: number } {
  const lines = codeLines(code);
  const cols = Math.min(CODE_MAX_COLS, Math.max(...lines.map((l) => l.length)));
  return {
    w: Math.round(Math.max(MIN_W, cols * CHAR_W + PAD)),
    h: HEAD + lines.length * LINE_H + PAD - 6,
  };
}

/** The language of a file, from its name: what the highlighter is asked for. */
const LANGS: Record<string, string> = {
  ts: "typescript",
  tsx: "tsx",
  js: "javascript",
  jsx: "jsx",
  mjs: "javascript",
  py: "python",
  rs: "rust",
  go: "go",
  java: "java",
  kt: "kotlin",
  rb: "ruby",
  cs: "csharp",
  swift: "swift",
  c: "c",
  h: "c",
  cpp: "cpp",
  hpp: "cpp",
  php: "php",
  sql: "sql",
  sh: "bash",
  proto: "proto",
  yaml: "yaml",
  yml: "yaml",
  json: "json",
  nix: "nix",
  ex: "elixir",
  scala: "scala",
  lua: "lua",
  zig: "zig",
  dart: "dart",
  vue: "vue",
  svelte: "svelte",
  prisma: "prisma",
  html: "html",
  css: "css",
};
export function langOfPath(path: string | undefined): string | undefined {
  const ext = /\.([A-Za-z0-9]+)$/.exec(path ?? "")?.[1]?.toLowerCase();
  return ext ? LANGS[ext] : undefined;
}

export interface CodeView {
  graph: CanvasGraph;
  kx: number;
  ky: number;
}

/** How far the drawing has to spread, each way, so no two boxes overlap at their new sizes. */
function spreadBy(nodes: CanvasNode[], size: (n: CanvasNode) => { w: number; h: number }) {
  let kx = 1;
  let ky = 1;
  const mid = (n: CanvasNode) => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 });
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) {
      const [a, b] = [nodes[i]!, nodes[j]!];
      const [sa, sb] = [size(a), size(b)];
      if (sa.w === a.w && sb.w === b.w && sa.h === a.h && sb.h === b.h) continue;
      const dx = Math.abs(mid(a).x - mid(b).x);
      const dy = Math.abs(mid(a).y - mid(b).y);
      const needX = dx > 1 ? ((sa.w + sb.w) / 2 + GAP) / dx : Infinity;
      const needY = dy > 1 ? ((sa.h + sb.h) / 2 + GAP) / dy : Infinity;
      // Apart one way is enough: the way that asks for less.
      if (needX <= needY) kx = Math.max(kx, needX);
      else if (Number.isFinite(needY)) ky = Math.max(ky, needY);
    }
  return { kx: Math.min(kx, 6), ky: Math.min(ky, 6) };
}

/** The graph with every box that has code drawn at its code's size, and the rest moved out to make room. */
export function codeGraph(
  graph: CanvasGraph,
  codeOf: (objectId: string) => string | undefined,
): CodeView {
  const size = (n: CanvasNode) => {
    const code = codeOf(n.id);
    return code ? codeSize(code) : { w: n.w, h: n.h };
  };
  if (!graph.nodes.some((n) => codeOf(n.id))) return { graph, kx: 1, ky: 1 };
  const { kx, ky } = spreadBy(graph.nodes, size);
  const pt = <P extends { x: number; y: number }>(p: P): P => ({ ...p, x: p.x * kx, y: p.y * ky });
  const nodes = graph.nodes.map((n) => {
    const s = size(n);
    return {
      ...n,
      x: Math.round((n.x + n.w / 2) * kx - s.w / 2),
      y: Math.round((n.y + n.h / 2) * ky - s.h / 2),
      w: s.w,
      h: s.h,
    };
  });
  const shape = (s: ArrowShape | undefined) =>
    s && {
      ...s,
      ...(s.bends ? { bends: s.bends.map(pt) } : {}),
      ...(s.split ? { split: pt(s.split) } : {}),
      ...(s.join ? { join: pt(s.join) } : {}),
    };
  // A frame holds what it held: its corners move out with everything else, with room for the
  // biggest box that grew.
  const grew = Math.max(0, ...nodes.map((n, i) => (n.w - graph.nodes[i]!.w) / 2));
  const grewY = Math.max(0, ...nodes.map((n, i) => (n.h - graph.nodes[i]!.h) / 2));
  const groups = graph.groups.map((g) => {
    const x0 = g.x * kx - grew;
    const y0 = g.y * ky - grewY;
    return {
      ...g,
      x: x0,
      y: y0,
      w: (g.x + g.w) * kx + grew - x0,
      h: (g.y + g.h) * ky + grewY - y0,
    };
  });
  return {
    graph: {
      ...graph,
      nodes,
      groups,
      edges: graph.edges.map((e) => ({ ...e, shape: shape(e.shape) })),
    },
    kx,
    ky,
  };
}
