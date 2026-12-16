import assert from "node:assert/strict";
import test from "node:test";
import {
  formatDecimal,
  formatDistance,
  formatIdr,
  formatInt,
  formatPct,
  formatSigned,
  setFormatLocale,
} from "./format.ts";

test("English keeps IDR shorthand and comma thousands", () => {
  setFormatLocale("en");
  assert.equal(formatIdr(50_000_000), "IDR 50M");
  assert.equal(formatIdr(2_500_000), "IDR 2.5M");
  assert.equal(formatIdr(1_250_000_000), "IDR 1.25B");
  assert.equal(formatIdr(18_000), "IDR 18,000");
  assert.equal(formatInt(47_295), "47,295");
  assert.equal(formatDecimal(91.94), "91.9");
});

test("Indonesian writes Rupiah in words and swaps the separators", () => {
  setFormatLocale("id");
  try {
    assert.equal(formatIdr(50_000_000), "Rp50 juta");
    assert.equal(formatIdr(2_500_000), "Rp2,5 juta");
    assert.equal(formatIdr(1_250_000_000), "Rp1,25 miliar");
    assert.equal(formatIdr(2_000_000_000), "Rp2 miliar");
    assert.equal(formatIdr(18_000), "Rp18.000");
    assert.equal(formatIdr(-5_000_000), "-Rp5 juta");
    assert.equal(formatIdr(4_500_000, { compact: false }), "Rp4.500.000");
    assert.equal(formatInt(47_295), "47.295");
    assert.equal(formatDecimal(91.94), "91,9");
    assert.equal(formatSigned(3.42), "+3,4");
    assert.equal(formatSigned(0), "0,0");
    assert.equal(formatPct(12.5), "12,5%");
    assert.equal(formatDistance(1500), "1,5 km");
    assert.equal(formatDistance(2000), "2 km");
  } finally {
    setFormatLocale("en");
  }
});
