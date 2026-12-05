import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { asksAboutCalculatorInput, parseBudgetChange, parseComparePair } from "./query.ts";

describe("follow-ups that change the budget", () => {
  for (const [text, idr] of [
    ["What if my budget is Rp75M?", 75_000_000],
    ["Rp100M", 100_000_000],
    ["what about Rp100M?", 100_000_000],
    ["What if I only have 30 million?", 30_000_000],
    ["kalau modal 30 juta?", 30_000_000],
    ["kalau 30jt?", 30_000_000],
  ] as const) {
    test(`"${text}" sets the budget`, () => assert.equal(parseBudgetChange(text), idr));
  }

  // Money about anything else used to re-run the search with that amount as the budget.
  for (const text of [
    "Is #1 still worth it if rent is Rp3M a month?",
    "kalau sewa 3 juta per bulan masih untung?",
    "Can I pay myself a salary of Rp5M?",
    "What if the price per customer is 25k?",
    "With a budget of Rp75M and rent of Rp3M, which is better?",
    "Which spot needs fewer customers if I spend 2 juta on ads each month and hire one person?",
  ]) {
    test(`"${text}" is left to the advisor`, () => assert.equal(parseBudgetChange(text), null));
  }

  test("no amount, no budget", () => assert.equal(parseBudgetChange("Which one is safer?"), null));
});

describe("questions the break-even sliders answer", () => {
  test("rent, prices and margin point to the sliders", () => {
    assert.ok(asksAboutCalculatorInput("What if rent is Rp3M?"));
    assert.ok(asksAboutCalculatorInput("kalau harga 20 ribu?"));
    assert.ok(!asksAboutCalculatorInput("Which one is safer for a beginner?"));
  });
});

describe("compare follow-ups", () => {
  test("English and Indonesian", () => {
    assert.deepEqual(parseComparePair("Compare #1 vs #2"), [0, 1]);
    assert.deepEqual(parseComparePair("bandingkan #1 dan #3"), [0, 2]);
  });
  test("one rank, or the same rank twice, is not a pair", () => {
    assert.equal(parseComparePair("compare the top 2"), null);
    assert.equal(parseComparePair("compare #2 vs #2"), null);
  });
});
