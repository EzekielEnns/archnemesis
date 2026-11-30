import { describe, expect, it } from "vitest";
import { codeGraph, codeLines, codeSize, langOfPath } from "./codeview.ts";
import type { CanvasGraph, CanvasNode } from "./project.ts";

const node = (id: string, x: number, y: number) => ({ id, x, y, w: 184, h: 72 }) as CanvasNode;
const overlap = (a: CanvasNode, b: CanvasNode) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("the Code layer", () => {
  it("draws boxes with code at their code's size, and spreads the rest so none overlap", () => {
    const code = "export const next = (plan: Plan, facts: Facts): Position =>\n  plan.steps[0];";
    const g = {
      nodes: [node("a", 0, 0), node("b", 260, 0), node("c", 0, 130), node("d", 260, 130)],
      edges: [{ id: "a>b", shape: { bends: [{ x: 100, y: 50 }], split: { x: 10, y: 20 } } }],
      groups: [{ id: "g", x: -20, y: -20, w: 500, h: 250 }],
    } as unknown as CanvasGraph;
    const out = codeGraph(g, (id) => (id === "d" ? undefined : code));
    const [a, b, , d] = out.graph.nodes as [CanvasNode, CanvasNode, CanvasNode, CanvasNode];
    expect(a.w).toBe(codeSize(code).w);
    expect(d.w).toBe(184);
    for (const x of out.graph.nodes)
      for (const y of out.graph.nodes) if (x !== y) expect(overlap(x, y)).toBe(false);
    // Order is kept, and hand-made corners move out with the boxes.
    expect(b.x).toBeGreaterThan(a.x);
    expect(out.graph.edges[0]!.shape!.bends![0]).toEqual({ x: 100 * out.kx, y: 50 * out.ky });
    // A frame still holds its boxes.
    const f = out.graph.groups[0]!;
    for (const n of out.graph.nodes) {
      expect(n.x).toBeGreaterThanOrEqual(f.x);
      expect(n.x + n.w).toBeLessThanOrEqual(f.x + f.w);
    }
  });
  it("leaves a view with no code as it is", () => {
    const g = { nodes: [node("a", 0, 0)], edges: [], groups: [] } as unknown as CanvasGraph;
    expect(codeGraph(g, () => undefined).graph).toBe(g);
  });
  it("cuts long code and knows a file's language", () => {
    const long = Array.from({ length: 40 }, (_, i) => `line ${i}`).join("\n");
    expect(codeLines(long)).toHaveLength(24);
    expect(codeLines(long).at(-1)).toBe("… 17 more lines");
    expect(langOfPath("app:packages/core/src/plan.ts")).toBe("typescript");
    expect(langOfPath("svc:cmd/main.go")).toBe("go");
    expect(langOfPath(undefined)).toBeUndefined();
  });
});
