import type { Metadata } from "next";
import { Suspense } from "react";
import { BlueprintDocument } from "@/components/results/BlueprintDocument";

export const metadata: Metadata = {
  title: "Launch Blueprint · Citylyst",
  description: "Printable field survey checklist, calibrated math, and 30-day Indonesia OSS-RBA launch roadmap.",
};

export default function BlueprintPage() {
  return (
    <Suspense
      fallback={
        <div className="bp-grid flex min-h-dvh items-center justify-center bg-canvas">
          <p className="mono-label bp-pulse text-ink-3">Preparing Launch Blueprint…</p>
        </div>
      }
    >
      <BlueprintDocument />
    </Suspense>
  );
}
