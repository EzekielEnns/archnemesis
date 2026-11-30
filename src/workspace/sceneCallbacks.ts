import { backend } from "../backend";
import { defaultName } from "./names";
// What the canvas tells us (clicks, drags, drops, right-clicks) and what we do about it: each
// one becomes an edit, a selection, a card or a menu. Bound once, so they read the latest model
// and tool through a ref.
import type { Dispatch, SetStateAction } from "react";
import { addObject, connect } from "../../shared/actions.ts";
import { boxSize } from "../../shared/model.ts";
import type { ArrowShape, ModelObject, ObjectKind, Op } from "../../shared/model.ts";
import type { ModelIndex } from "../../shared/project.ts";
import { iconOf } from "../../shared/navtree.ts";
import { Scene, type Selection } from "../canvas/Scene";
import type { Store } from "../store";
import { showObjectTab } from "../ui/Inspector";
import { type NoteDraft } from "../ui/Notes";
import { notePerf } from "../ui/Perf";
import { type ToolId } from "../ui/Chrome";

import type { MutableRefObject } from "react";
import type { SceneCallbacks } from "../canvas/Scene";
import type { LatestRef } from "./latest";
import { moveHandler } from "./sceneMove";
import { placeHandler } from "./scenePlace";
import { selectHandler } from "./sceneSelect";
import type { useOverlays } from "./useOverlays";

export interface SceneDeps {
  store: Store;
  latest: LatestRef;
  open: (objectId: string) => void;
  makeConnection: (
    from: string,
    to: string,
    s: Scene,
    like?: string,
    split?: { x: number; y: number },
    join?: { onto: string; at: { x: number; y: number } },
  ) => void;
  pointer: MutableRefObject<{ x: number; y: number } | null>;
  groupRef: MutableRefObject<(ids: string[]) => void>;
  setNoteSel: Dispatch<SetStateAction<string | null>>;
  setDraft: Dispatch<SetStateAction<NoteDraft | null>>;
  setConnectFrom: Dispatch<SetStateAction<string | null>>;
  setTool: Dispatch<SetStateAction<ToolId>>;
  setSel: Dispatch<SetStateAction<Selection>>;
  setPanel: Dispatch<SetStateAction<boolean>>;
  setFresh: Dispatch<SetStateAction<string | null>>;
  setEdgeEdit: ReturnType<typeof useOverlays>["setEdgeEdit"];
  setDropHint: ReturnType<typeof useOverlays>["setDropHint"];
  setRenaming: ReturnType<typeof useOverlays>["setRenaming"];
  setMenu: ReturnType<typeof useOverlays>["setMenu"];
  setZoom: Dispatch<SetStateAction<number>>;
}

/**
 * The shared end of a split or join is pinned by one arrow: the one just dragged. Any other of
 * the group lets go of it, or the line would follow whichever came last.
 */
function letGo(
  idx: ModelIndex,
  d: string,
  from: string,
  to: string,
  shape: Partial<ArrowShape>,
): Op[] {
  const others: Op[] = [];
  const same = (a?: { x: number; y: number }, b?: { x: number; y: number }) =>
    !!a && !!b && a.x === b.x && a.y === b.y;
  for (const o of idx.arrows.values()) {
    if (o.diagramId !== d || (o.from === from && o.to === to)) continue;
    const next = { ...o };
    if (shape.fromSide && o.fromSide && o.from === from && same(o.split, shape.split)) {
      delete next.fromSide;
      delete next.fromAt;
    }
    if (shape.toSide && o.toSide && o.to === to && same(o.join, shape.join)) {
      delete next.toSide;
      delete next.toAt;
    }
    if (next.fromSide !== o.fromSide || next.toSide !== o.toSide)
      others.push({ op: "arrow.put", arrow: next });
  }
  return others;
}

export function sceneCallbacks(deps: SceneDeps, getScene: () => Scene): SceneCallbacks {
  const { store, latest, open, makeConnection, pointer, groupRef } = deps;
  const { setEdgeEdit, setDropHint, setRenaming, setMenu, setZoom, setPanel } = deps;
  return {
    onStats: notePerf,
    onSelect: selectHandler(deps, getScene),
    onResize: (id, w, h) => {
      const { idx: i, diagramId: d, run: r } = latest.current;
      const prev = d ? i.placements.get(d)?.get(id) : undefined;
      if (prev) void r([{ op: "placement.put", placement: { ...prev, w, h } }], "resize");
    },
    onEditEdge: (id, x, y, line) => {
      const s = getScene();
      const e = latest.current.graph?.edges.find((g) => g.id === id);
      // One of the names listed on an arrow that stands for several: that connection's.
      const named =
        line !== undefined && e?.labels?.[line]
          ? e.connectionIds.find(
              (c) => latest.current.idx.connections.get(c)?.name === e.labels![line],
            )
          : undefined;
      if (e?.connectionIds.length === 1) setEdgeEdit({ connectionId: e.connectionIds[0]!, x, y });
      else if (named) setEdgeEdit({ connectionId: named, x, y });
      else s.select({ nodes: [], edge: id }, true);
    },
    onArrowShape: (from, to, drawnShape) => {
      const { diagramId: d, run: r, spread: sp } = latest.current;
      if (latest.current.codeOn) return false;
      const up = (b: { x: number; y: number }) => ({ x: b.x, y: Math.round(sp.up(b.y)) });
      const shape = drawnShape && {
        ...drawnShape,
        ...(drawnShape.bends ? { bends: drawnShape.bends.map(up) } : {}),
        ...(drawnShape.split ? { split: up(drawnShape.split) } : {}),
        ...(drawnShape.join ? { join: up(drawnShape.join) } : {}),
      };
      if (!d || !store.canEdit) return false;
      const op: Op = shape
        ? { op: "arrow.put", arrow: { diagramId: d, from, to, ...shape } }
        : { op: "arrow.delete", diagramId: d, from, to };
      const others = shape ? letGo(latest.current.idx, d, from, to, shape) : [];
      void r([op, ...others], shape ? "shape arrow" : "reset arrow");
      return true;
    },
    onSplitMove: (arrows, kind, at) => {
      const { diagramId: d, run: r, spread: sp, idx: i } = latest.current;
      if (!d || !store.canEdit) return false;
      const p = { x: at.x, y: Math.round(sp.up(at.y)) };
      const ops: Op[] = arrows.map(({ from, to }) => ({
        op: "arrow.put",
        arrow: { ...i.arrows.get(`${d}|${from}>${to}`), diagramId: d, from, to, [kind]: p },
      }));
      void r(ops, `move ${kind}`);
      return true;
    },
    // Simple mode: right-click on a box or an arrow opens its panel instead of the menu.
    onDropHint: setDropHint,
    onGroupDraw: (ids) => {
      latest.current.setTool("select");
      if (!ids.length)
        return latest.current.toast("Draw the frame around some boxes to group them", "error");
      groupRef.current(ids);
    },
    onContext: (t) => {
      const several =
        t.kind === "node" &&
        latest.current.sel.nodes.length > 1 &&
        latest.current.sel.nodes.includes(t.id ?? "");
      if (latest.current.simple && (t.kind === "node" || t.kind === "edge") && !several) {
        setMenu(null);
        setPanel(true);
        return;
      }
      setMenu(t);
    },
    onPointer: (cursor) => {
      if (cursor) pointer.current = cursor;
      latest.current.setPresence({ cursor });
    },
    onDragging: (moving) => latest.current.setPresence({ moving: moving ?? [] }, !moving),
    onZoom: (z) => setZoom(Math.round(z * 100) / 100),
    // Technology logos come from the backend, so the canvas makes no request of its own.
    loadIcon: (technology, color) => backend.icons.svg(technology, color),
    onPlace: placeHandler(deps, getScene),
    onMove: moveHandler(latest),
    onConnect: (from, to, like, split, join) => {
      // Drawn with the connect tool: that's the connection made, back to selecting.
      if (latest.current.tool === "connect") {
        deps.setConnectFrom(null);
        latest.current.setTool("select");
      }
      makeConnection(from, to, getScene(), like, split, join);
    },
    onOpen: open,
    onOffDiagram: () => showObjectTab("connections"),
    onRename: (id) => {
      const s = getScene();
      const r = s.clientRectOf(id);
      if (r) setRenaming({ id, x: r.x, y: r.y, w: r.w, scale: r.scale });
    },
    onConnectNew: (from, at, frame) => {
      const s = getScene();
      const { idx: i, diagramId: d, run: r } = latest.current;
      const src = i.objects.get(from);
      if (!d || !src || !store.canEdit) return;
      // What the new box is: dropped in a file, a function in that file; from a function,
      // another function in its file; otherwise the same kind as where the arrow started.
      const inFrame = frame ? i.objects.get(frame) : undefined;
      const fields: Partial<ModelObject> = {};
      let kind: ObjectKind = src.kind === "actor" ? "app" : src.kind;
      if (inFrame && iconOf(inFrame) === "file") {
        kind = "function";
        fields.parentId = inFrame.id;
      } else if (inFrame) {
        fields.parentId = inFrame.id;
        if (kind === "function") kind = "module";
      } else if (src.kind === "function" && src.parentId) fields.parentId = src.parentId;
      else if (src.kind === "library") kind = "library";
      // Simple mode: the kind last picked in the toolbar, whatever the arrow started from.
      const picked = latest.current.simple ? latest.current.lastKind : null;
      if (picked) kind = picked;
      fields.name = defaultName(kind);
      const size = boxSize(kind);
      const { ops, object } = addObject(
        i,
        d,
        kind,
        { x: at.x - size.w / 2, y: at.y - size.h / 2 },
        fields,
      );
      const c = connect(from, object.id);
      void r([...ops, ...c.ops], `add ${fields.name} from ${src.name}`).then(() => {
        s.select({ nodes: [object.id], edge: null }, true);
        if (latest.current.simple) return latest.current.openFresh(object.id);
        // Straight into naming it.
        setTimeout(() => {
          const rect = s.clientRectOf(object.id);
          if (rect)
            setRenaming({ id: object.id, x: rect.x, y: rect.y, w: rect.w, scale: rect.scale });
        }, 80);
      });
    },
  };
}
