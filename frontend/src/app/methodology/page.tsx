import type { Metadata } from "next";
import { MethodologyContent } from "@/components/methodology/MethodologyContent";

export const metadata: Metadata = {
  title: "Methodology, validation & responsible AI",
  description:
    "How Citylyst computes Feasibility and Opportunity Gap, how the holdout test works, which open data it uses, and what it cannot see.",
};

export default function MethodologyPage() {
  return <MethodologyContent />;
}
