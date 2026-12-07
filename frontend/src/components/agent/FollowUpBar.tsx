"use client";

import { useState, type FormEvent } from "react";
import { ArrowUp, MessageSquare, Sparkles, X } from "lucide-react";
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
        setNotice(
          bi(
            `There ${recs.length === 1 ? "is only 1 result" : `are only ${recs.length} results`} to compare.`,
            `Hanya ada ${recs.length} hasil untuk dibandingkan.`,
          ),
        );
      }
      return;
    }

    const budget = parseBudgetChange(value);
    if (budget) {
      setBudget(budget);
      setText("");
      void run({ budget_idr: budget });
      setNotice(bi(`Budget changed to ${formatIdr(budget)}.`, `Modal diubah menjadi ${formatIdr(budget)}.`));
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
          : bi("What if there are 2 more rivals & higher rent?", "Bagaimana jika ada 2 pesaing lagi & sewa naik?"),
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
        bi("Why wasn't Rungkut in the top 5?", "Kenapa Rungkut tidak masuk 5 teratas?"),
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

      <form
        onSubmit={handleSubmit}
        className={cx(
          "flex items-center gap-2 px-3 py-2.5 sm:px-5",
          discussionOpen && "mx-auto w-full max-w-[828px]",
        )}
      >
        {discussionMessages.length > 0 ? (
          <button
            type="button"
            onClick={() => setDiscussionOpen(!discussionOpen)}
            aria-expanded={discussionOpen}
            className={cx(
              "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-[12px] font-medium transition-colors",
              discussionOpen
                ? "border-strong bg-ink text-surface"
                : "border-strong bg-signal-soft text-ink hover:bg-signal hover:text-surface",
            )}
          >
            <MessageSquare aria-hidden size={13} strokeWidth={1.85} />
            <span>
              {bi("Chat", "Chat AI")} ({discussionMessages.length})
            </span>
          </button>
        ) : (
          <label
            htmlFor="follow-up"
            className="hidden shrink-0 items-center gap-1.5 text-[12px] font-semibold text-ink md:inline-flex"
          >
            <span className="flex size-5 items-center justify-center rounded-full bg-signal-soft text-signal-text">
              <Sparkles aria-hidden size={11} strokeWidth={2} />
            </span>
            {bi("Ask AI", "Tanya AI")}
          </label>
        )}

        <div className="flex h-10 min-w-0 flex-1 items-center rounded-xl border border-hairline bg-canvas/70 shadow-xs transition-colors focus-within:border-strong focus-within:bg-surface focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-blueprint">
          <input
            id="follow-up"
            type="text"
            value={text}
            disabled={!ready || busy}
            onChange={(event) => setText(event.target.value)}
            placeholder={
              discussionStatus === "streaming"
                ? bi("AI is analyzing tools & verifying numbers…", "AI sedang menganalisis & memverifikasi angka…")
                : runStatus === "running"
                  ? t("advisor.thinking")
                  : ready
                    ? isDesktop
                      ? selected
                        ? bi(
                            `Message Citylyst AI about ${selected.area_name}…`,
                            `Kirim pesan ke Citylyst AI soal ${selected.area_name}…`,
                          )
                        : t("advisor.placeholder")
                      : bi("Message Citylyst AI…", "Tanya Citylyst AI…")
                    : isDesktop
                      ? bi(
                          "Run a search first to discuss results with Citylyst AI",
                          "Jalankan pencarian dulu untuk mulai chat dengan Citylyst AI",
                        )
                      : bi("Run a search first, then chat here", "Jalankan pencarian dulu, lalu chat di sini")
            }
            className="h-full min-w-0 flex-1 bg-transparent px-3.5 text-[13.5px] text-ink outline-none placeholder:text-ink-3 disabled:cursor-not-allowed"
          />
          <button
            type="submit"
            disabled={!ready || busy || !text.trim()}
            aria-label={bi("Send message to advisor", "Kirim pertanyaan ke penasihat AI")}
            className={cx(
              "mr-1.5 flex size-7 shrink-0 items-center justify-center rounded-lg transition-colors duration-200 ease-bp",
              ready && !busy && text.trim()
                ? "bg-ink text-surface hover:bg-signal"
                : "bg-subtle text-ink-3",
            )}
          >
            <ArrowUp aria-hidden size={14} strokeWidth={2} />
          </button>
        </div>

        {ready && !busy && !discussionOpen && (
          <div className="hidden shrink-0 items-center gap-1.5 lg:flex" data-locale={locale}>
            {suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => submit(suggestion)}
                className="h-9 max-w-[230px] truncate rounded-xl border border-hairline bg-surface px-3 text-[12px] text-ink-2 transition-colors duration-200 ease-bp hover:border-strong hover:text-ink"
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
