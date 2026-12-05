import { ArrowUpRight, MapPinOff } from "lucide-react";
import { cx } from "@/components/blueprint/primitives";
import { IS_FIXTURE } from "@/lib/api/client";
import type { PermitRiskLevel, RecommendationItem, ZoningStatus } from "@/types/citylyst";

const RISK_META: Record<PermitRiskLevel, { label: string; step: number; needs: string }> = {
  low: { label: "Low", step: 1, needs: "NIB only" },
  medium_low: { label: "Medium-low", step: 2, needs: "NIB + self-declared standard" },
  medium_high: { label: "Medium-high", step: 3, needs: "NIB + verified standard" },
  high: { label: "High", step: 4, needs: "NIB + full permit" },
};

const ZONING_META: Record<ZoningStatus, { title: string; body: string }> = {
  allowed: { title: "Zoning: allowed", body: "The local spatial plan (RDTR) permits this business activity here." },
  restricted: {
    title: "Zoning: restricted",
    body: "The local spatial plan (RDTR) limits or forbids this business activity here.",
  },
  not_available: {
    title: "Zoning map not available here",
    body: "No digital zoning map (RDTR) was found for this spot, so we will not guess. Check the official map before signing a lease.",
  },
};

/** Licensing and zoning for Indonesia's risk-based OSS system, with local terms explained inline. */
export function PermitCard({ permit }: { permit: RecommendationItem["permit"] }) {
  const risk = RISK_META[permit.risk_level];
  const zoning = ZONING_META[permit.zoning_status];

  return (
    <div className="space-y-2.5">
      <div className="flex items-start gap-3">
        <div className="shrink-0 border border-strong px-2 py-1 text-center">
          <p className="mono-label text-ink-3">KBLI</p>
          <p className="font-mono text-[17px] font-semibold leading-tight text-ink">{permit.kbli_code}</p>
        </div>
        <div className="min-w-0">
          <p className="text-[13px] font-medium leading-snug text-ink">{permit.kbli_title}</p>
          <p className="mt-0.5 text-[11.5px] leading-snug text-ink-3">
            KBLI is Indonesia&apos;s standard business classification code.
          </p>
        </div>
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-2">
          <p className="mono-label text-ink-3">Permit level (OSS-RBA)</p>
          <p className="font-mono text-[12px] text-ink">
            {risk.label} · {risk.needs}
          </p>
        </div>
        <div className="mt-1 grid grid-cols-4 gap-0.5" role="img" aria-label={`Risk tier ${risk.step} of 4: ${risk.label}`}>
          {[1, 2, 3, 4].map((step) => (
            <span key={step} className={cx("h-1.5", step <= risk.step ? "bg-ink" : "bg-subtle")} />
          ))}
        </div>
        <p className="mt-1.5 text-[12.5px] leading-snug text-ink-2">{permit.license_summary}</p>
        <p className="mt-0.5 text-[11.5px] leading-snug text-ink-3">
          OSS-RBA is the national risk-based online licensing system. NIB is the business ID number it issues.
        </p>
      </div>

      {permit.special_requirements.length > 0 && (
        <div>
          <p className="mono-label text-ink-3">Special requirements</p>
          <ul className="mt-1 space-y-1">
            {permit.special_requirements.map((requirement) => (
              <li key={requirement.text} className="flex gap-1.5 text-[12.5px] leading-snug text-ink-2">
                <span aria-hidden className="mt-[7px] size-1 shrink-0 bg-warn" />
                <span>
                  {requirement.text}
                  {requirement.source_url && (
                    <>
                      {" "}
                      <a
                        href={requirement.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="whitespace-nowrap text-blueprint underline underline-offset-2"
                      >
                        regulation ↗
                      </a>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="border border-dashed border-hairline bg-canvas p-2.5">
        <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink">
          <MapPinOff aria-hidden size={14} strokeWidth={1.5} className="text-ink-3" />
          {zoning.title}
        </p>
        <p className="mt-1 text-[12px] leading-snug text-ink-2">{zoning.body}</p>
        <a
          href={permit.gistaru_url}
          target="_blank"
          rel="noreferrer"
          className="mt-1.5 inline-flex min-h-7 items-center gap-1 text-[12.5px] font-medium text-blueprint underline underline-offset-2"
        >
          Verify on GISTARU
          <ArrowUpRight aria-hidden size={13} strokeWidth={1.5} />
        </a>
      </div>

      {IS_FIXTURE && (
        <p className="text-[11.5px] leading-snug text-warn-text">
          Fixture licensing table: codes and tiers are drafts. Verify them on OSS before relying on them.
        </p>
      )}
    </div>
  );
}
