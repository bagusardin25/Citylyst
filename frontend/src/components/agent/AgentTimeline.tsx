"use client";

import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, Check, ChevronRight, RotateCcw, X } from "lucide-react";
import { Button, MonoLabel, cx } from "@/components/blueprint/primitives";
import { IS_FIXTURE } from "@/lib/api/client";
import { formatDuration } from "@/lib/format";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { AgentStepEvent } from "@/types/citylyst";

const EASE = [0.22, 1, 0.36, 1] as const;

function StatusGlyph({ status }: { status: AgentStepEvent["status"] }) {
  if (status === "done") {
    return (
      <span className="flex size-4 items-center justify-center rounded-full bg-ink text-surface">
        <Check aria-hidden size={10} strokeWidth={2.5} />
      </span>
    );
  }
  if (status === "error") {
    return (
      <span className="flex size-4 items-center justify-center rounded-full bg-avoid text-surface">
        <X aria-hidden size={10} strokeWidth={2.5} />
      </span>
    );
  }
  return (
    <span className="flex size-4 items-center justify-center">
      <span className="bp-pulse size-2.5 rounded-full bg-signal" />
    </span>
  );
}

function StepRow({ step, last }: { step: AgentStepEvent; last: boolean }) {
  const open = useWorkspaceStore((s) => s.openStepId === step.step_id);
  const toggleStep = useWorkspaceStore((s) => s.toggleStep);
  const hasPayload = Boolean(step.raw_output);
  const panelId = `payload-${step.step_id}`;
  return (
    <motion.li
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: EASE }}
      className="relative pl-6"
      id={`step-${step.step_id}`}
    >
      {!last && <span aria-hidden className="absolute bottom-0 left-[7.5px] top-5 w-px bg-hairline" />}
      <span className="absolute left-0 top-[2px]">
        <StatusGlyph status={step.status} />
      </span>
      <button
        type="button"
        onClick={() => toggleStep(step.step_id)}
        disabled={!hasPayload}
        aria-expanded={hasPayload ? open : undefined}
        aria-controls={hasPayload ? panelId : undefined}
        title={hasPayload ? "Show the raw tool output" : undefined}
        className="group block w-full pb-2 text-left disabled:cursor-default"
      >
        <span className="flex items-baseline gap-1.5">
          <span className="font-mono text-[10.5px] text-ink-3">{String(step.index).padStart(2, "0")}</span>
          <span
            className={cx(
              "min-w-0 flex-1 font-mono text-[11.5px] leading-snug text-ink",
              open ? "break-words" : "truncate",
            )}
          >
            {step.label}
          </span>
          {step.duration_ms !== undefined && (
            <span
              className="shrink-0 font-mono text-[10.5px] text-ink-3"
              title={IS_FIXTURE ? "Simulated latency (fixture mode)" : "Tool latency"}
            >
              {formatDuration(step.duration_ms)}
            </span>
          )}
          {hasPayload && (
            <ChevronRight
              aria-hidden
              size={12}
              strokeWidth={1.75}
              className={cx(
                "shrink-0 self-center text-ink-3 transition-transform duration-200 ease-bp group-hover:text-ink",
                open && "rotate-90",
              )}
            />
          )}
        </span>
        <span
          className={cx(
            "mt-px block pl-[22px] pr-4 text-[12px] leading-snug text-ink-2",
            !open && "truncate",
          )}
        >
          {step.status === "running" ? "Running…" : (step.summary ?? "")}
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && hasPayload && (
          <motion.div
            id={panelId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: EASE }}
            className="overflow-hidden"
          >
            <div className="mb-3 border border-hairline bg-subtle">
              <p className="mono-label border-b border-hairline px-2 py-1 text-ink-3">
                Raw tool output · {step.tool}
              </p>
              <pre
                tabIndex={0}
                className="scroll-thin max-h-56 overflow-auto px-2 py-1.5 font-mono text-[10.5px] leading-relaxed text-ink"
              >
                {JSON.stringify(step.raw_output, null, 2)}
              </pre>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

/**
 * The instrument log. Each row is one real tool call; opening it shows the raw
 * payload, which is the audit trail behind every number in the results.
 */
export function AgentTimeline() {
  const steps = useWorkspaceStore((s) => s.steps);
  const runStatus = useWorkspaceStore((s) => s.runStatus);
  const runError = useWorkspaceStore((s) => s.runError);
  const retry = useWorkspaceStore((s) => s.retry);

  const totalMs = steps.reduce((sum, step) => sum + (step.duration_ms ?? 0), 0);
  const status =
    runStatus === "running"
      ? "Running"
      : runStatus === "error"
        ? "Stopped"
        : steps.length > 0
          ? `${steps.length} tool calls · ${formatDuration(totalMs)}`
          : "Idle";

  return (
    <section aria-label="Agent timeline" className="border-b border-hairline px-3.5 pb-1.5 pt-3">
      <div className="mb-2 flex items-center gap-2">
        <h2 className="mono-label text-ink">Agent timeline</h2>
        <span aria-hidden className="h-px flex-1 bg-hairline" />
        <span
          className={cx("mono-label", runStatus === "running" ? "text-signal-text" : "text-ink-3")}
          role="status"
          aria-live="polite"
        >
          {status}
        </span>
      </div>

      {steps.length === 0 && runStatus !== "error" && (
        <p className="pb-2 text-[12.5px] leading-snug text-ink-3">
          Tool calls stream here as the agent works. Every number in the results traces back to one of them —
          open a row to read its raw output.
        </p>
      )}

      {steps.length > 0 && (
        <ol>
          {steps.map((step, i) => (
            <StepRow key={step.step_id} step={step} last={i === steps.length - 1} />
          ))}
        </ol>
      )}

      {runStatus === "error" && (
        <div role="alert" className="mb-2 mt-1 border border-avoid/40 bg-surface p-2.5">
          <p className="flex items-start gap-1.5 text-[13px] font-medium text-avoid">
            <AlertTriangle aria-hidden size={15} strokeWidth={1.5} className="mt-px shrink-0" />
            The analysis could not finish
          </p>
          <p className="mt-1 text-[12.5px] leading-snug text-ink-2">
            {runError} Your inputs and the map are unchanged.
          </p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={() => void retry()}>
            <RotateCcw aria-hidden size={12} strokeWidth={1.5} />
            Try again
          </Button>
        </div>
      )}
    </section>
  );
}

/**
 * The agent's narrative, kept apart from the structured results. Citation pills
 * jump to the tool call each sentence is grounded in; numbers the server could
 * not match to tool output are flagged rather than silently shown.
 */
export function AgentSynthesis() {
  const result = useWorkspaceStore((s) => s.result);
  const runStatus = useWorkspaceStore((s) => s.runStatus);
  const focusStep = useWorkspaceStore((s) => s.focusStep);
  const synthesis = result?.synthesis;
  if (!synthesis || runStatus !== "done") return null;

  return (
    <section aria-label="Agent synthesis" className="px-3.5 pb-4">
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: EASE, delay: 0.25 }}
        className="border border-hairline bg-canvas p-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <MonoLabel tone="ink">Agent synthesis</MonoLabel>
          <MonoLabel>{synthesis.origin === "template" ? "Template · no LLM" : "LLM · numbers verified"}</MonoLabel>
        </div>
        <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">{synthesis.text}</p>
        {synthesis.flagged_numbers.length > 0 && (
          <p className="mt-1.5 flex items-start gap-1.5 text-[12px] text-avoid">
            <AlertTriangle aria-hidden size={13} strokeWidth={1.5} className="mt-px shrink-0" />
            Numbers not found in tool output: {synthesis.flagged_numbers.join(", ")}
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <span className="text-[11.5px] text-ink-3">Grounded in:</span>
          {synthesis.citations.map((citation) => (
            <button
              key={citation.step_id}
              type="button"
              onClick={() => focusStep(citation.step_id)}
              className="min-h-6 rounded-bp border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10.5px] text-blueprint hover:border-blueprint"
            >
              {citation.label}
            </button>
          ))}
        </div>
      </motion.div>
    </section>
  );
}
