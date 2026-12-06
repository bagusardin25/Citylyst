"use client";

import { useState, type FormEvent } from "react";
import { ArrowUp, MessageSquare, X } from "lucide-react";
import { cx } from "@/components/blueprint/primitives";
import { hasFieldChanges, spotStorageKey } from "@/lib/calibration";
import { CITY_SWITCHING, currentCity } from "@/lib/city";
import { formatIdr } from "@/lib/format";
import { useIsDesktop } from "@/lib/hooks";
import { parseBudgetChange, parseComparePair } from "@/lib/query";
import { useI18n } from "@/lib/useI18n";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import { DiscussionThread } from "./DiscussionThread";

/**
 * Grounded multi-turn advisor bar.
 * Short "Compare #1 vs #2" opens the side-by-side table, budget changes re-run
 * with the new capital, and all rich follow-ups stream into the verified
 * multi-turn DiscussionThread with live tool calls and map choreography.
 */
export function FollowUpBar() {
  const result = useWorkspaceStore((s) => s.result);
  const runStatus = useWorkspaceStore((s) => s.runStatus);
  const selected = useWorkspaceStore((s) => s.selected);
  const notice = useWorkspaceStore((s) => s.notice);
  const setNotice = useWorkspaceStore((s) => s.setNotice);
  const setBudget = useWorkspaceStore((s) => s.setBudget);
  const run = useWorkspaceStore((s) => s.run);
  const openCompare = useWorkspaceStore((s) => s.openCompare);

  const discussionOpen = useWorkspaceStore((s) => s.discussionOpen);
  const setDiscussionOpen = useWorkspaceStore((s) => s.setDiscussionOpen);
  const discussionStatus = useWorkspaceStore((s) => s.discussionStatus);
  const discussionMessages = useWorkspaceStore((s) => s.discussionMessages);
  const discussionSuggestions = useWorkspaceStore((s) => s.discussionSuggestions);
  const sendDiscussion = useWorkspaceStore((s) => s.sendDiscussion);

  const spotKey = selected ? spotStorageKey(currentCity(), selected.id) : null;
  const hasField = useWorkspaceStore((s) => (spotKey ? hasFieldChanges(s.fieldFindings[spotKey]) : false));

  const [text, setText] = useState("");
  const isDesktop = useIsDesktop();
  const { locale, t, bi } = useI18n();

  const recs = result?.recommendations ?? [];
  const ready = runStatus === "done" && Boolean(result);
  const busy = runStatus === "running" || discussionStatus === "streaming";

  function submit(raw: string) {
    const value = raw.trim();
    if (!value || !ready || busy) return;

    // Compact "Compare #1 vs #2" opens the visual table; richer comparison questions go to the advisor.
    const wordCount = value.split(/\s+/).length;
    const pair = wordCount <= 5 ? parseComparePair(value) : null;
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
      void run({ budget_idr: budget });
      setNotice(`Budget changed to ${formatIdr(budget)}.`);
      return;
    }

    setText("");
    setNotice(null);
    void sendDiscussion(value);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submit(text);
  }

  const defaultSuggestions: string[] = selected
    ? [
        hasField
          ? bi("Re-evaluate with my field findings", "Evaluasi ulang dengan hasil surveiku")
          : bi("Stress-test: +2 unmapped rivals & rent +30%", "Uji skenario: +2 pesaing rumahan & sewa +30%"),
        bi("Other businesses at this spot?", "Usaha lain yang cocok di titik ini?"),
      ]
    : [
        CITY_SWITCHING
          ? currentCity() === "malang"
            ? bi("Compare Malang vs Surabaya", "Bandingkan Malang vs Surabaya")
            : bi("Compare Surabaya vs Malang", "Bandingkan Surabaya vs Malang")
          : recs.length >= 2
            ? bi("Compare risks of #1 vs #2", "Bandingkan risiko #1 vs #2")
            : bi("Other businesses at spot #1?", "Usaha lain di titik #1?"),
        bi("Why wasn't Rungkut in the top 5?", "Kenapa Rungkut nggak masuk top 5?"),
      ];

  const suggestions = (discussionSuggestions.length > 0 ? discussionSuggestions : defaultSuggestions).slice(0, 2);

  return (
    <div className="relative z-20 shrink-0 border-t border-hairline bg-surface">
      <DiscussionThread />

      {notice && (
        <div role="status" className="flex items-start gap-2 border-b border-hairline bg-canvas px-3 py-1.5 sm:px-4">
          <p className="min-w-0 flex-1 text-[12.5px] text-ink-2">{notice}</p>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label={bi("Dismiss message", "Tutup pesan")}
            className="flex size-6 shrink-0 items-center justify-center rounded-bp text-ink-3 hover:bg-subtle hover:text-ink"
          >
            <X aria-hidden size={13} strokeWidth={1.5} />
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex items-center gap-2 px-3 py-2 sm:px-4">
        {discussionMessages.length > 0 ? (
          <button
            type="button"
            onClick={() => setDiscussionOpen(!discussionOpen)}
            aria-expanded={discussionOpen}
            className={cx(
              "mono-label inline-flex h-8 shrink-0 items-center gap-1.5 rounded-bp border px-2 transition-colors",
              discussionOpen
                ? "border-strong bg-ink text-surface"
                : "border-strong bg-signal-soft text-ink hover:bg-signal",
            )}
          >
            <MessageSquare aria-hidden size={12} strokeWidth={1.75} />
            <span>{bi("Chat", "Diskusi")} ({discussionMessages.length})</span>
          </button>
        ) : (
          <label htmlFor="follow-up" className="mono-label hidden shrink-0 text-ink-3 md:block">
            {bi("Ask advisor", "Tanya AI")}
          </label>
        )}

        <div className="flex h-9 min-w-0 flex-1 items-center rounded-bp border border-hairline bg-surface focus-within:border-strong focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-blueprint">
          <input
            id="follow-up"
            type="text"
            value={text}
            disabled={!ready || busy}
            onChange={(event) => setText(event.target.value)}
            placeholder={
              discussionStatus === "streaming"
                ? bi("Checking tools & verifying numbers…", "Mengecek data & memverifikasi angka…")
                : runStatus === "running"
                  ? t("advisor.thinking")
                  : ready
                    ? isDesktop
                      ? selected
                        ? bi(
                            `Ask about ${selected.area_name}: “Other businesses here?” or “What if rent is Rp5M?”`,
                            `Tanya soal ${selected.area_name}: “Usaha lain di sini?” atau “Kalau sewa Rp5 juta?”`,
                          )
                        : t("advisor.placeholder")
                      : bi("Ask about a spot, what-if rent, or area…", "Tanya lokasi, skenario sewa, atau area…")
                    : isDesktop
                      ? bi(
                          "Run a search first to discuss results with the advisor",
                          "Jalankan pencarian dulu untuk berdiskusi dengan penasihat AI",
                        )
                      : bi("Run a search first, then ask here", "Jalankan pencarian dulu, lalu tanya di sini")
            }
            className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-[13.5px] text-ink outline-none placeholder:text-ink-3 disabled:cursor-not-allowed"
          />
          <button
            type="submit"
            disabled={!ready || busy || !text.trim()}
            aria-label={bi("Send message to advisor", "Kirim pertanyaan ke penasihat AI")}
            className={cx(
              "mr-1 flex size-7 shrink-0 items-center justify-center rounded-bp border transition-colors duration-200 ease-bp",
              ready && !busy && text.trim()
                ? "border-strong bg-signal text-ink hover:bg-signal-dark hover:text-surface"
                : "border-hairline text-ink-3",
            )}
          >
            <ArrowUp aria-hidden size={14} strokeWidth={1.75} />
          </button>
        </div>

        {ready && !busy && (
          <div className="hidden shrink-0 items-center gap-1.5 lg:flex" data-locale={locale}>
            {suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => submit(suggestion)}
                className="h-8 max-w-[230px] truncate rounded-bp border border-hairline bg-surface px-2.5 text-[12px] text-ink-2 transition-colors duration-200 ease-bp hover:border-strong hover:text-ink"
                title={suggestion}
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
