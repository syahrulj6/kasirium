import { describe, expect, it } from "vitest";

import { toCsv } from "~/lib/csv";
import { addBillingCycle, getMonthRange } from "~/lib/timezone";

describe("toCsv", () => {
  it("escapes commas, quotes, and newlines", () => {
    const csv = toCsv(
      [
        { name: 'Warung "Barokah", Jaya', note: "line1\nline2", qty: 2 },
        { name: null, note: "plain", qty: 0 },
      ],
      ["name", "note", "qty"],
    );
    expect(csv.split("\n")[0]).toBe("name,note,qty");
    expect(csv).toContain('"Warung ""Barokah"", Jaya"');
    expect(csv).toContain('"line1');
  });
});

describe("billing time helpers", () => {
  it("computes monthly and yearly cycles", () => {
    const start = new Date("2026-01-31T10:00:00.000Z");
    const monthly = addBillingCycle(start, "MONTHLY");
    expect(monthly.getMonth()).not.toBe(0);
    expect(monthly.getTime()).toBeGreaterThan(start.getTime());

    const yearly = addBillingCycle(
      new Date("2026-03-15T00:00:00.000Z"),
      "YEARLY",
    );
    expect(yearly.getUTCFullYear()).toBe(2027);
    expect(yearly.getUTCMonth()).toBe(2);
  });

  it("computes month range in merchant timezone", () => {
    const now = new Date("2026-02-15T10:00:00.000Z");
    const jakarta = getMonthRange("Asia/Jakarta", now);
    expect(jakarta.start.toISOString()).toBe("2026-01-31T17:00:00.000Z");
    expect(jakarta.end.toISOString()).toBe("2026-02-28T17:00:00.000Z");

    const utc = getMonthRange("UTC", now);
    expect(utc.start.toISOString()).toBe("2026-02-01T00:00:00.000Z");
    expect(utc.end.toISOString()).toBe("2026-03-01T00:00:00.000Z");
  });
});
