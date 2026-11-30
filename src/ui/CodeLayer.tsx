// The Code layer's drawing: over each box that has a code sketch, that code, highlighted, at the
// box's place and size (the box itself is drawn bigger underneath; see shared/codeview). It takes
// no clicks: picking, opening and connecting a box work as on any other.
import { useEffect, useState } from "react";
import { codeLines, langOfPath } from "../../shared/codeview.ts";
import type { CanvasNode, ModelIndex } from "../../shared/project.ts";
import { worldToScreen } from "../canvas/camera";
import type { Scene, SceneView } from "../canvas/Scene";

const THEME = "github-dark-default";
/** Highlighted before, by language and text. */
const done = new Map<string, string>();

async function highlight(code: string, lang: string): Promise<string | null> {
  const { codeToHtml } = await import("shiki");
  try {
    return await codeToHtml(code, { lang, theme: THEME });
  } catch {
    // A language it doesn't know: plain.
    return null;
  }
}

function Highlighted({ code, lang }: { code: string; lang: string | undefined }) {
  const key = `${lang}\n${code}`;
  // What came back, with what it was for: a box whose code changed shows plain until its own is in.
  const [got, setGot] = useState<{ key: string; html: string } | null>(null);
  useEffect(() => {
    if (done.has(key) || !lang) return;
    let live = true;
    void highlight(code, lang).then((h) => {
      if (!h) return;
      done.set(key, h);
      if (live) setGot({ key, html: h });
    });
    return () => {
      live = false;
    };
  }, [key, code, lang]);
  const html = done.get(key) ?? (got?.key === key ? got.html : null);
  // Shiki's output is its own markup around escaped text.
  if (html) return <div className="code-node-body" dangerouslySetInnerHTML={{ __html: html }} />;
  return (
    <div className="code-node-body">
      <pre>{code}</pre>
    </div>
  );
}

/** The path that says what language a box's code is in: its own, else the nearest box it's inside. */
function pathOf(idx: ModelIndex, id: string): string | undefined {
  for (
    let at = idx.objects.get(id);
    at;
    at = at.parentId ? idx.objects.get(at.parentId) : undefined
  )
    if (at.path) return at.path;
  return undefined;
}

export function CodeLayer(p: { scene: Scene | null; idx: ModelIndex; nodes: CanvasNode[] }) {
  const [view, setView] = useState<SceneView | null>(null);
  useEffect(() => {
    const off = p.scene?.watch((v) => setView({ camera: v.camera, moving: v.moving }));
    return () => void off?.();
  }, [p.scene]);
  if (!view) return null;
  const cam = view.camera;
  return (
    <div className="code-layer">
      {p.nodes.map((n) => {
        const o = idx(p.idx, n);
        if (!o?.code) return null;
        const at = worldToScreen(cam, n);
        const path = pathOf(p.idx, n.id);
        return (
          <div
            key={n.id}
            className="code-node"
            style={{
              transform: `translate(${at.x}px, ${at.y}px) scale(${cam.scale})`,
              width: n.w,
              height: n.h,
            }}
          >
            <div className="code-node-head">
              <b>{o.name}</b>
              <span>
                {path
                  ?.replace(/^[^:]*:/, "")
                  .split("/")
                  .slice(-2)
                  .join("/")}
              </span>
            </div>
            <Highlighted code={codeLines(o.code).join("\n")} lang={langOfPath(path)} />
          </div>
        );
      })}
    </div>
  );
}

const idx = (i: ModelIndex, n: CanvasNode) => (n.folded ? undefined : i.objects.get(n.id));
