import { describe, expect, it } from "vitest";

import { formatRupiah, formatRupiahInput, parseRupiah } from "~/lib/format";

describe("formatRupiah", () => {
  it("formats numbers and numeric strings with Indonesian separators", () => {
    expect(formatRupiah(0)).toBe("Rp 0");
    expect(formatRupiah(25000)).toBe("Rp 25.000");
    expect(formatRupiah("99000.00")).toBe("Rp 99.000");
    expect(formatRupiah("1250000")).toBe("Rp 1.250.000");
  });

  it("rounds to whole rupiah and formats negatives", () => {
    expect(formatRupiah(1234.5)).toBe("Rp 1.235");
    expect(formatRupiah(-5000)).toBe("-Rp 5.000");
  });

  it("accepts Decimal-like objects", () => {
    expect(formatRupiah({ toString: () => "15000.00" })).toBe("Rp 15.000");
  });

  it("falls back to Rp 0 for missing or invalid values", () => {
    expect(formatRupiah(null)).toBe("Rp 0");
    expect(formatRupiah(undefined)).toBe("Rp 0");
    expect(formatRupiah("")).toBe("Rp 0");
    expect(formatRupiah("abc")).toBe("Rp 0");
    expect(formatRupiah(Number.NaN)).toBe("Rp 0");
  });
});

describe("formatRupiahInput", () => {
  it("formats raw digits with thousand separators", () => {
    expect(formatRupiahInput("25000")).toBe("25.000");
    expect(formatRupiahInput("1250000")).toBe("1.250.000");
    expect(formatRupiahInput("0")).toBe("0");
  });

  it("strips non-digits and leading zeros", () => {
    expect(formatRupiahInput("0012000")).toBe("12.000");
    expect(formatRupiahInput("abc")).toBe("");
    expect(formatRupiahInput("")).toBe("");
    expect(formatRupiahInput(null)).toBe("");
  });
});

describe("parseRupiah", () => {
  it("parses formatted rupiah safely", () => {
    expect(parseRupiah("Rp 25.000")).toBe(25000);
    expect(parseRupiah("")).toBe(0);
    expect(parseRupiah("abc")).toBe(0);
  });
});
