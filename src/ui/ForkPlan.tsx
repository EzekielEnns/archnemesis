// A fork's plan, on its card in the branches view: what the fork is for, kept current by whoever
// (person or agent) is working on it. It reads as text and opens for editing on a click. A scratch
// fork (a try at an idea) says so above it, with Keep.
import { useState } from "react";
import type { ForkInfo } from "../../shared/api";
import { TextField } from "./TextField";

export function ForkPlan(p: {
  fork: ForkInfo;
  busy: boolean;
  save: (set: { plan?: string; keep?: boolean }) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [all, setAll] = useState(false);
  const plan = p.fork.plan ?? "";
  const long = plan.length > 220 || plan.split("\n").length > 5;
  return (
    <div className="br-plan">
      {p.fork.scratch && (
        <div className="br-scratch-row">
          <span className="br-scratch">scratch</span>
          <span className="br-scratch-t">a try at an idea</span>
          <span className="grow" />
          <button
            className="br-keep"
            disabled={p.busy}
            data-tip="This is the one: it stops being a scratch fork"
            onClick={() => p.save({ keep: true })}
          >
            Keep
          </button>
        </div>
      )}
      {editing ? (
        <TextField
          multiline
          autoFocus
          saveOnClose
          className="br-plan-in"
          value={plan}
          placeholder="What this fork is for: the goal, what's in and out, the steps, what's still undecided."
          onCommit={(v) => v !== plan && p.save({ plan: v })}
          onDone={() => setEditing(false)}
        />
      ) : (
        <>
          <button
            className={`br-plan-text${all ? " all" : ""}${plan ? "" : " empty"}`}
            data-tip="Click to edit the plan"
            onClick={() => setEditing(true)}
          >
            {plan || "Add a plan: what this fork is for"}
          </button>
          {long && (
            <button className="br-plan-more" onClick={() => setAll(!all)}>
              {all ? "Show less" : "Show all"}
            </button>
          )}
        </>
      )}
    </div>
  );
}
