"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, Check, ChevronDown, ChevronRight, RotateCcw, ShieldCheck, X } from "lucide-react";
import { Button, MonoLabel, cx } from "@/components/blueprint/primitives";
import { IS_FIXTURE } from "@/lib/api/client";
import { formatDuration } from "@/lib/format";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { AgentStepEvent } from "@/types/citylyst";

const EASE = [0.22, 1, 0.36, 1] as const;

const TOOL_TITLES: Record<string, { step: string; short: string }> = {
  get_city_profile: { step: "Checked city overview", short: "City overview" },
  score_locations: { step: "Scored matching neighborhoods", short: "Location scores" },
  get_similar_areas: { step: "Compared similar neighborhoods", short: "Similar areas" },
  get_competitors: { step: "Checked nearby competitors", short: "Competitors" },
  get_saturated: { step: "Flagged overcrowded options", short: "Crowded areas" },
  check_permit: { step: "Checked permits & zoning", short: "Permits" },
  required_customers: { step: "Calculated daily customers needed", short: "Break-even" },
  get_demand: { step: "Checked nearby residents & trends", short: "Local demand" },
  get_anchors: { step: "Checked nearby crowd pullers", short: "Crowd pullers" },
  compare: { step: "Compared two locations", short: "Comparison" },
  inspect_area_by_name: { step: "Checked named neighborhood", short: "Area lookup" },
  alternatives_at_cell: { step: "Ranked alternative businesses here", short: "Alternatives" },
  simulate_what_if: { step: "Simulated field / what-if scenario", short: "What-if math" },
  compare_cities: { step: "Compared opportunities across cities", short: "Cross-city" },
};

function friendlyStepTitle(step: AgentStepEvent): string {
  return TOOL_TITLES[step.tool]?.step ?? step.label;
}

function friendlyCitationLabel(rawLabel: string): string {
  return TOOL_TITLES[rawLabel]?.short ?? rawLabel.replace(/_/g, " ");
}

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
        title={hasPayload ? "Inspect the raw data behind this step" : undefined}
        className="group block w-full pb-2 text-left disabled:cursor-default"
      >
        <span className="flex items-baseline gap-1.5">
          <span className="font-mono text-[10.5px] text-ink-3">{String(step.index).padStart(2, "0")}</span>
          <span
            className={cx(
              "min-w-0 flex-1 text-[12.5px] font-medium leading-snug text-ink",
              open ? "break-words" : "truncate",
            )}
          >
            {friendlyStepTitle(step)}
          </span>
          {step.duration_ms !== undefined && (
            <span
              className="shrink-0 font-mono text-[10.5px] text-ink-3"
              title={IS_FIXTURE ? "Simulated timing (sample mode)" : "Step duration"}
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
          {step.status === "running" ? "Checking…" : (step.summary ?? "")}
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
              <p className="mono-label truncate border-b border-hairline px-2 py-1 text-ink-3" title={step.label}>
                Data audit · {step.label}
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
 * Live audit log of every check behind the numbers. Expands automatically
 * while running, folds into a neat summary strip once done so results sit
 * immediately in view, and re-opens whenever a citation is clicked.
 */
export function AgentTimeline() {
  const steps = useWorkspaceStore((s) => s.steps);
  const runStatus = useWorkspaceStore((s) => s.runStatus);
  const runError = useWorkspaceStore((s) => s.runError);
  const openStepId = useWorkspaceStore((s) => s.openStepId);
  const retry = useWorkspaceStore((s) => s.retry);
  const [expanded, setExpanded] = useState(true);

  useEffect(() => {
    if (runStatus === "running" || runStatus === "error") {
      setExpanded(true);
    } else if (runStatus === "done" && !openStepId) {
      setExpanded(false);
    }
  }, [runStatus, openStepId]);

  useEffect(() => {
    if (!openStepId) return;
    setExpanded(true);
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.getElementById(`step-${openStepId}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [openStepId]);

  const totalMs = steps.reduce((sum, step) => sum + (step.duration_ms ?? 0), 0);
  const canToggle = steps.length > 0 && runStatus === "done";
  const status =
    runStatus === "running"
      ? "Checking data…"
      : runStatus === "error"
        ? "Stopped"
        : steps.length > 0
          ? `${steps.length} checks · ${formatDuration(totalMs)}`
          : "Ready";

  return (
    <section aria-label="How we checked this" className="border-b border-hairline px-3.5 py-2.5">
      {canToggle ? (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          className="flex w-full items-center gap-2 text-left"
        >
          <ShieldCheck aria-hidden size={14} strokeWidth={1.75} className="shrink-0 text-fit" />
          <span className="min-w-0 flex-1 text-[12.5px] font-medium text-ink">
            {steps.length} data checks verified
            <span className="ml-1.5 font-mono text-[11px] font-normal text-ink-3">{formatDuration(totalMs)}</span>
          </span>
          <span className="mono-label text-blueprint">{expanded ? "Hide" : "Inspect"}</span>
          <ChevronDown
            aria-hidden
            size={13}
            strokeWidth={1.75}
            className={cx("shrink-0 text-ink-3 transition-transform duration-200 ease-bp", expanded && "rotate-180")}
          />
        </button>
      ) : (
        <div className="flex items-center gap-2">
          <h2 className="mono-label text-ink">How we check</h2>
          <span aria-hidden className="h-px flex-1 bg-hairline" />
          <span
            className={cx("mono-label", runStatus === "running" ? "text-signal-text" : "text-ink-3")}
            role="status"
            aria-live="polite"
          >
            {status}
          </span>
        </div>
      )}

      {steps.length === 0 && runStatus !== "error" && (
        <p className="mt-1.5 text-[12.5px] leading-snug text-ink-3">
          Each step appears here as we check residents, competitors, and permits. Tap any completed step to inspect the
          raw data.
        </p>
      )}

      {steps.length > 0 && expanded && (
        <ol className="mt-2.5">
          {steps.map((step, i) => (
            <StepRow key={step.step_id} step={step} last={i === steps.length - 1} />
          ))}
        </ol>
      )}

      {runStatus === "error" && (
        <div role="alert" className="mt-2 border border-avoid/40 bg-surface p-2.5">
          <p className="flex items-start gap-1.5 text-[13px] font-medium text-avoid">
            <AlertTriangle aria-hidden size={15} strokeWidth={1.5} className="mt-px shrink-0" />
            We could not finish checking this area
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
 * Plain-English summary of the run, placed right above the ranked cards so
 * users immediately get the answer. Citation buttons open the exact data step.
 */
export function AgentSynthesis() {
  const result = useWorkspaceStore((s) => s.result);
  const runStatus = useWorkspaceStore((s) => s.runStatus);
  const focusStep = useWorkspaceStore((s) => s.focusStep);
  const synthesis = result?.synthesis;
  if (!synthesis || runStatus !== "done") return null;

  return (
    <section aria-label="AI Summary" className="border-b border-hairline px-3.5 py-3">
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: EASE }}
        className="border border-hairline bg-canvas p-3"
      >
        <div className="flex items-center justify-between gap-2">
          <MonoLabel tone="ink">Summary</MonoLabel>
          <span
            className="mono-label inline-flex items-center gap-1 text-fit"
            title={
              synthesis.origin === "template"
                ? "Generated directly from structured city data"
                : "Every figure in this summary was checked automatically against our data tools"
            }
          >
            <ShieldCheck aria-hidden size={12} strokeWidth={2} />
            {synthesis.origin === "template" ? "Direct from data" : "Numbers verified"}
          </span>
        </div>
        <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">{synthesis.text}</p>
        {synthesis.flagged_numbers.length > 0 && (
          <p className="mt-1.5 flex items-start gap-1.5 text-[12px] text-avoid">
            <AlertTriangle aria-hidden size={13} strokeWidth={1.5} className="mt-px shrink-0" />
            Figures not matched to our data: {synthesis.flagged_numbers.join(", ")}
          </p>
        )}
        {synthesis.citations.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1">
            <span className="text-[11.5px] text-ink-3">Check data:</span>
            {synthesis.citations.map((citation) => (
              <button
                key={citation.step_id}
                type="button"
                onClick={() => focusStep(citation.step_id)}
                title={`Inspect ${citation.label}`}
                className="min-h-6 rounded-bp border border-hairline bg-surface px-1.5 py-0.5 text-[11px] font-medium text-blueprint hover:border-blueprint"
              >
                {friendlyCitationLabel(citation.label)}
              </button>
            ))}
          </div>
        )}
      </motion.div>
    </section>
  );
}
