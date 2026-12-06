"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { MonoLabel, cx } from "@/components/blueprint/primitives";
import { hasFieldChanges, spotStorageKey } from "@/lib/calibration";
import { currentCity } from "@/lib/city";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { AgentStepEvent, DiscussionMessage } from "@/types/citylyst";

const STEP_LABELS: Record<string, string> = {
  inspect_area_by_name: "Checked neighborhood",
  alternatives_at_cell: "Ranked alternative businesses",
  simulate_what_if: "Simulated what-if scenario",
  get_similar_areas: "Compared similar areas",
  get_competitors: "Checked nearby competitors",
  get_demand: "Checked local demand",
  get_anchors: "Checked crowd pullers",
  check_permit: "Checked permits & KBLI",
  required_customers: "Computed break-even",
  compare: "Compared two spots",
  compare_cities: "Compared opportunities across cities",
};

function StepAuditList({ steps }: { steps: AgentStepEvent[] }) {
  const applyStepMapAction = useWorkspaceStore((s) => s.applyStepMapAction);
  const [openRawId, setOpenRawId] = useState<string | null>(null);

  if (steps.length === 0) return null;

  return (
    <ul className="mb-2 space-y-1">
      {steps.map((step) => {
        const expanded = openRawId === step.step_id;
        return (
          <li key={step.step_id} className="border border-hairline bg-surface">
            <div className="flex items-center gap-1.5 px-2 py-1">
              <span
                className={cx(
                  "flex size-3.5 shrink-0 items-center justify-center rounded-full",
                  step.status === "done" ? "bg-ink text-surface" : "bg-signal/20",
                )}
              >
                {step.status === "done" ? (
                  <Check aria-hidden size={9} strokeWidth={2.5} />
                ) : (
                  <span className="bp-pulse size-1.5 rounded-full bg-signal" />
                )}
              </span>
              <button
                type="button"
                disabled={!step.raw_output}
                onClick={() => setOpenRawId(expanded ? null : step.step_id)}
                className="flex min-w-0 flex-1 items-baseline gap-1.5 text-left disabled:cursor-default"
              >
                <span className="text-[11.5px] font-medium text-ink">
                  {STEP_LABELS[step.tool] ?? step.label}
                </span>
                {step.summary && (
                  <span className="min-w-0 flex-1 truncate text-[11px] text-ink-2">{step.summary}</span>
                )}
                {step.raw_output && (
                  <ChevronRight
                    aria-hidden
                    size={11}
                    className={cx("shrink-0 self-center text-ink-3 transition-transform", expanded && "rotate-90")}
                  />
                )}
              </button>
              {step.map_action && (
                <button
                  type="button"
                  onClick={() => applyStepMapAction(step.map_action)}
                  title="Focus this result on the map"
                  className="mono-label inline-flex h-5 shrink-0 items-center gap-0.5 rounded-[2px] border border-hairline px-1.5 text-[9.5px] text-blueprint hover:border-blueprint"
                >
                  <MapPin aria-hidden size={10} />
                  Map
                </button>
              )}
            </div>
            {expanded && step.raw_output && (
              <pre className="scroll-thin max-h-40 overflow-auto border-t border-hairline bg-subtle px-2 py-1.5 font-mono text-[10px] leading-relaxed text-ink">
                {JSON.stringify(step.raw_output, null, 2)}
              </pre>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function MessageBubble({ message }: { message: DiscussionMessage }) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[82%] border border-strong bg-ink px-3 py-2 text-[13px] leading-snug text-surface">
          {message.text}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[92%] border border-hairline bg-canvas p-2.5">
      {message.steps && message.steps.length > 0 && <StepAuditList steps={message.steps} />}
      <div className="flex items-center justify-between gap-2">
        <MonoLabel tone="ink">Citylyst advisor</MonoLabel>
        <span
          className="mono-label inline-flex items-center gap-1 text-fit"
          title={
            message.origin === "llm"
              ? "Every figure in this answer was checked against our deterministic tools"
              : "Computed directly from structured city data"
          }
        >
          <ShieldCheck aria-hidden size={11} strokeWidth={2} />
          {message.origin === "llm" ? "Numbers verified" : "Direct from data"}
        </span>
      </div>
      <p className="mt-1.5 text-[13px] leading-relaxed text-ink">{message.text}</p>
      {message.flagged_numbers && message.flagged_numbers.length > 0 && (
        <p className="mt-1.5 flex items-start gap-1 text-[11.5px] text-avoid">
          <AlertTriangle aria-hidden size={12} className="mt-0.5 shrink-0" />
          Unmatched figures: {message.flagged_numbers.join(", ")}
        </p>
      )}
    </div>
  );
}

/**
 * Collapsible grounded multi-turn thread anchored directly above FollowUpBar.
 * Streams deterministic tool checks, moves the map, and keeps every number audited.
 */
export function DiscussionThread() {
  const open = useWorkspaceStore((s) => s.discussionOpen);
  const setOpen = useWorkspaceStore((s) => s.setDiscussionOpen);
  const status = useWorkspaceStore((s) => s.discussionStatus);
  const error = useWorkspaceStore((s) => s.discussionError);
  const messages = useWorkspaceStore((s) => s.discussionMessages);
  const liveSteps = useWorkspaceStore((s) => s.discussionLiveSteps);
  const clearDiscussion = useWorkspaceStore((s) => s.clearDiscussion);
  const selected = useWorkspaceStore((s) => s.selected);
  const spotKey = selected ? spotStorageKey(currentCity(), selected.id) : null;
  const hasField = useWorkspaceStore((s) => (spotKey ? hasFieldChanges(s.fieldFindings[spotKey]) : false));
  const hasSliders = useWorkspaceStore((s) =>
    spotKey ? Object.keys(s.breakEvenOverrides[spotKey] ?? {}).length > 0 : false,
  );
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [open, messages.length, liveSteps.length, status]);

  if (!open || (messages.length === 0 && status === "idle" && !error)) return null;

  return (
    <section
      aria-label="Grounded advisor discussion"
      className="border-b border-strong bg-surface shadow-float"
    >
      <header className="flex items-center gap-2 border-b border-hairline bg-canvas px-3 py-1.5 sm:px-4">
        <MessageSquare aria-hidden size={13} strokeWidth={1.75} className="shrink-0 text-signal-text" />
        <MonoLabel tone="ink">Grounded advisor</MonoLabel>
        <span className="min-w-0 truncate text-[12px] text-ink-2">
          {selected
            ? `Context: ${selected.business_name} · ${selected.area_name}`
            : "Context: Current recommendations"}
        </span>
        {(hasField || hasSliders) && (
          <span className="mono-label hidden rounded-[2px] border border-fit/40 bg-fit/10 px-1.5 py-0.5 text-[9.5px] text-fit sm:inline">
            {hasField ? "+ field check" : "+ custom sliders"}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={clearDiscussion}
              title="Clear discussion thread"
              className="inline-flex h-6 items-center gap-1 rounded-bp px-1.5 text-[11px] text-ink-3 hover:bg-subtle hover:text-ink"
            >
              <Trash2 aria-hidden size={11} />
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Minimize discussion"
            className="inline-flex h-6 items-center gap-1 rounded-bp border border-hairline bg-surface px-2 text-[11px] text-ink-2 hover:border-strong hover:text-ink"
          >
            <ChevronDown aria-hidden size={12} />
            Hide
          </button>
        </div>
      </header>

      <div
        ref={scrollRef}
        className="scroll-thin max-h-[min(320px,40dvh)] space-y-2.5 overflow-y-auto px-3 py-3 sm:px-4"
      >
        {messages.map((m) => (
          <MessageBubble key={m.id} message={m} />
        ))}

        {status === "streaming" && (
          <div className="max-w-[92%] border border-hairline bg-canvas p-2.5">
            <StepAuditList steps={liveSteps} />
            <p className="mono-label bp-pulse text-signal-text">
              {liveSteps.length > 0 ? "Verifying numbers & writing reply…" : "Running deterministic data tools…"}
            </p>
          </div>
        )}

        {status === "error" && error && (
          <div role="alert" className="border border-avoid/40 bg-surface p-2.5 text-[12.5px] text-avoid">
            {error}
          </div>
        )}
      </div>
    </section>
  );
}
