import assert from "node:assert/strict";
import test from "node:test";
import { idrInText, localizeEmptyText } from "./i18nData.ts";

test("reads Rupiah amounts written either way", () => {
  assert.equal(idrInText("at least IDR 25M"), 25_000_000);
  assert.equal(idrInText("IDR 1.5B"), 1_500_000_000);
  assert.equal(idrInText("IDR 18,000"), 18_000);
  assert.equal(idrInText("Rp2,5 juta"), 2_500_000);
  assert.equal(idrInText("Rp18.000"), 18_000);
  assert.equal(idrInText("no money here"), null);
});

test("budget messages from the backend read in Indonesian with the amount kept", () => {
  assert.equal(
    localizeEmptyText("No tracked business type starts at IDR 15M or less.", "id"),
    "Belum ada jenis usaha yang bisa dimulai dengan modal IDR 15M atau kurang.",
  );
  assert.equal(
    localizeEmptyText("Raise the budget to at least IDR 25M — the lowest entry point (Eatery).", "id"),
    "Naikkan modal ke minimal IDR 25M, modal awal termurah (warung makan).",
  );
  assert.equal(
    localizeEmptyText("No area passed the feasibility, gap and distance filters.", "id"),
    "Belum ada area yang lolos saringan permintaan, ruang usaha, dan jarak.",
  );
  assert.equal(localizeEmptyText("Loosen a filter and run again.", "en"), "Loosen a filter and run again.");
});

test("English numbers in backend text read the Indonesian way", async () => {
  const { idNumberStyle, localizeAvoidNote, localizeStepSummary } = await import("./i18nData.ts");
  assert.equal(idNumberStyle("1,090 cells, 11.6 typical, 2,912.5 avg, 15 plain"), "1.090 cells, 11,6 typical, 2.912,5 avg, 15 plain");
  assert.equal(localizeStepSummary("1,090 H3 cells · 6 open data layers", "id"), "1.090 sel H3 · 6 lapisan data terbuka");
  assert.equal(localizeStepSummary("1,090 H3 cells · 6 open data layers", "en"), "1,090 H3 cells · 6 open data layers");
  assert.equal(
    localizeAvoidNote("16 already operate where similar areas support about 0.8.", "id"),
    "Sudah ada 16 usaha beroperasi, padahal area serupa rata-rata hanya menampung ~0,8.",
  );
});
