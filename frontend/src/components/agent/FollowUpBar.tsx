"use client";

import { useState, type FormEvent } from "react";
import { ArrowUp, X } from "lucide-react";
import { cx } from "@/components/blueprint/primitives";
import { IS_FIXTURE } from "@/lib/api/client";
import { formatIdr } from "@/lib/format";
import { asksAboutCalculatorInput, parseBudgetChange, parseComparePair } from "@/lib/query";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";

/**
 * What-if and compare follow-ups. Budget changes and comparisons are resolved
 * from structured data; anything else goes to the live agent (and says so
 * honestly when only the fixture is available).
 */
export function FollowUpBar() {
  const result = useWorkspaceStore((s) => s.result);
  const runStatus = useWorkspaceStore((s) => s.runStatus);
  const mode = useWorkspaceStore((s) => s.mode);
  const notice = useWorkspaceStore((s) => s.notice);
  const setNotice = useWorkspaceStore((s) => s.setNotice);
  const setBudget = useWorkspaceStore((s) => s.setBudget);
  const run = useWorkspaceStore((s) => s.run);
  const openCompare = useWorkspaceStore((s) => s.openCompare);
  const [text, setText] = useState("");

  const recs = result?.recommendations ?? [];
  const ready = runStatus === "done" && Boolean(result);
  const busy = runStatus === "running";

  function submit(raw: string) {
    const value = raw.trim();
    if (!value || !ready) return;

    const pair = parseComparePair(value);
    if (pair) {
      const [a, b] = [recs[pair[0]], recs[pair[1]]];
      if (a && b) {
        openCompare(a, b);
        setText("");
        setNotice(null);
      } else {
        setNotice(`There ${recs.length === 1 ? "is only 1 result" : `are only ${recs.length} results`} to compare.`);
      }
      return;
    }

    const budget = parseBudgetChange(value);
    if (budget) {
      setBudget(budget);
      setText("");
      // After run(): starting a run clears the notice (synchronously, before its first await).
      void run({ budget_idr: budget });
      setNotice(`Budget changed to ${formatIdr(budget)}.`);
      return;
    }

    const sliderTip = asksAboutCalculatorInput(value)
      ? "To try your own rent, price or margin, open a result and use the sliders under Daily customers needed."
      : null;
    if (IS_FIXTURE) {
      setNotice(
        sliderTip ??
          "Free-form questions need the live advisor. In sample mode, try changing your budget or typing “compare #1 vs #2”.",
      );
      return;
    }
    setText("");
    void run({ query_text: value });
    setNotice(sliderTip);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submit(text);
  }

  const suggestions = [
    mode !== "find_location" ? "What if my budget is Rp75M?" : null,
    recs.length >= 2 ? "Compare #1 vs #2" : null,
  ].filter((s): s is string => Boolean(s));

  return (
    <div className="relative z-20 shrink-0 border-t border-hairline bg-surface">
      {notice && (
        <div role="status" className="flex items-start gap-2 border-b border-hairline bg-canvas px-3 py-1.5 sm:px-4">
          <p className="min-w-0 flex-1 text-[12.5px] text-ink-2">{notice}</p>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss message"
            className="flex size-6 shrink-0 items-center justify-center rounded-bp text-ink-3 hover:bg-subtle hover:text-ink"
          >
            <X aria-hidden size={13} strokeWidth={1.5} />
          </button>
        </div>
      )}
      <form onSubmit={handleSubmit} className="flex items-center gap-2 px-3 py-2 sm:px-4">
        <label htmlFor="follow-up" className="mono-label hidden shrink-0 text-ink-3 md:block">
          Ask follow-up
        </label>
        <div className="flex h-9 min-w-0 flex-1 items-center rounded-bp border border-hairline bg-surface focus-within:border-strong focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-blueprint">
          <input
            id="follow-up"
            type="text"
            value={text}
            disabled={!ready}
            onChange={(event) => setText(event.target.value)}
            placeholder={
              busy
                ? "Checking local data…"
                : ready
                  ? "Try “What if my budget is Rp75M?” or “Compare #1 vs #2”"
                  : "Run a search first to ask follow-up questions here"
            }
            className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-[13.5px] text-ink outline-none placeholder:text-ink-3 disabled:cursor-not-allowed"
          />
          <button
            type="submit"
            disabled={!ready || !text.trim()}
            aria-label="Send follow-up"
            className={cx(
              "mr-1 flex size-7 shrink-0 items-center justify-center rounded-bp border transition-colors duration-200 ease-bp",
              ready && text.trim()
                ? "border-strong bg-signal text-ink hover:bg-signal-dark hover:text-surface"
                : "border-hairline text-ink-3",
            )}
          >
            <ArrowUp aria-hidden size={14} strokeWidth={1.75} />
          </button>
        </div>
        {ready && (
          <div className="hidden shrink-0 items-center gap-1.5 lg:flex">
            {suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => submit(suggestion)}
                className="h-8 rounded-bp border border-hairline bg-surface px-2.5 text-[12.5px] text-ink-2 transition-colors duration-200 ease-bp hover:border-strong hover:text-ink"
              >
                {suggestion}
              </button>
            ))}
          </div>
        )}
      </form>
    </div>
  );
}
