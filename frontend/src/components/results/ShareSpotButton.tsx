"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, Share2 } from "lucide-react";
import { cx } from "@/components/blueprint/primitives";
import { requiredCustomers } from "@/lib/breakEven";
import {
  computeCalibration,
  hasFieldChanges,
  mergeBreakEvenInputs,
  spotStorageKey,
} from "@/lib/calibration";
import { cityMeta, currentCity } from "@/lib/city";
import { buildShareUrl, buildWhatsAppShareUrl, compactFieldFindings } from "@/lib/shareSpot";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { RecommendationItem } from "@/types/citylyst";

/**
 * Zero-login share menu: encodes the current spot, slider assumptions, CapEx split,
 * and field verification findings into a self-contained URL + WhatsApp share link.
 */
export function ShareSpotButton({
  item,
  cityId,
  className,
}: {
  item: RecommendationItem;
  cityId?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const city = cityId ?? currentCity();
  const spotKey = spotStorageKey(city, item.id);
  const budgetIdr = useWorkspaceStore((s) => s.budgetIdr);
  const overrides = useWorkspaceStore((s) => s.breakEvenOverrides[spotKey]);
  const alloc = useWorkspaceStore((s) => s.capitalAllocations[spotKey]);
  const findings = useWorkspaceStore((s) => s.fieldFindings[spotKey]);
  const runBasis = useWorkspaceStore((s) => s.result?.ranking?.basis);

  useEffect(() => {
    if (!open) return;
    function onOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [open]);

  function getUrls() {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://citylyst.app";
    const shareUrl = buildShareUrl(origin, {
      v: 1,
      c: city,
      b: item.business_id,
      h: item.h3_index,
      cap: budgetIdr > 0 ? budgetIdr : item.break_even_defaults.initial_capital_idr,
      ov: overrides && Object.keys(overrides).length > 0 ? overrides : undefined,
      ff: compactFieldFindings(findings),
      alloc: alloc && Object.keys(alloc).length > 0 ? alloc : undefined,
    });
    const effectiveBe = mergeBreakEvenInputs(
      item.break_even_defaults,
      overrides,
      findings?.actual_monthly_rent_idr,
    );
    const perDay = Math.ceil(requiredCustomers(effectiveBe).perDay);
    const cal = hasFieldChanges(findings) && findings ? computeCalibration(item, findings, overrides, runBasis) : null;
    const whatsappUrl = buildWhatsAppShareUrl(shareUrl, {
      businessName: item.business_name,
      areaName: item.area_name,
      cityLabel: cityMeta(city).label,
      customersPerDay: perDay,
      verdictLabel: cal ? cal.verdict.toUpperCase() : undefined,
    });
    return { shareUrl, whatsappUrl };
  }

  async function handleCopy() {
    const { shareUrl } = getUrls();
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = shareUrl;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  }

  const urls = open ? getUrls() : null;

  return (
    <div ref={rootRef} className={cx("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title="Share this spot analysis (includes your sliders & field findings)"
        className={cx(
          "mono-label inline-flex h-7 items-center gap-1 rounded-bp border px-2 transition-colors",
          open || copied
            ? "border-strong bg-ink text-surface"
            : "border-hairline bg-surface text-ink-2 hover:border-strong hover:text-ink",
        )}
      >
        {copied ? <Check aria-hidden size={11} strokeWidth={2.25} /> : <Share2 aria-hidden size={11} strokeWidth={1.75} />}
        {copied ? "Copied" : "Share"}
      </button>

      {open && urls && (
        <div
          role="dialog"
          aria-label="Share spot analysis"
          className="absolute right-0 top-full z-40 mt-1.5 w-[264px] border border-strong bg-surface p-3 shadow-float"
        >
          <p className="text-[12.5px] font-semibold text-ink">Share this spot snapshot</p>
          <p className="mt-0.5 text-[11px] leading-snug text-ink-2">
            Encodes your rent, break-even sliders, CapEx split, and field check in one zero-login link.
          </p>
          <div className="mt-2.5 space-y-1.5">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="flex h-8 w-full items-center justify-center gap-1.5 rounded-bp border border-strong bg-signal text-[12px] font-medium text-ink hover:bg-signal-dark hover:text-surface"
            >
              {copied ? <Check aria-hidden size={13} /> : <Copy aria-hidden size={13} />}
              {copied ? "Link copied to clipboard" : "Copy shareable link"}
            </button>
            <a
              href={urls.whatsappUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => setOpen(false)}
              className="flex h-8 w-full items-center justify-center gap-1.5 rounded-bp border border-hairline bg-canvas text-[12px] font-medium text-ink hover:border-strong"
            >
              Send via WhatsApp
              <ExternalLink aria-hidden size={12} />
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
