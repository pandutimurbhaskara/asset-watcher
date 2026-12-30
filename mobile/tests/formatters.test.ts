import { describe, expect, it } from "vitest";

import {
  formatDailyChange,
  formatPrice,
  formatPriceTimestamp,
} from "../src/features/watchlist/business/formatters";

describe("formatPrice", () => {
  it("formats high-priced shares with commas and two decimals", () => {
    expect(formatPrice(700000)).toBe("$700,000.00");
    expect(formatPrice(590.88)).toBe("$590.88");
    expect(formatPrice(1541.536668)).toBe("$1,541.54");
  });

  it("formats sub-dollar and sub-cent coins without scientific notation or rounding to zero", () => {
    expect(formatPrice(0.452)).toBe("$0.452");
    expect(formatPrice(0.05)).toBe("$0.05");
    expect(formatPrice(0.00000042)).toBe("$0.00000042");
    expect(formatPrice(0.0000123456)).toBe("$0.00001235");
    expect(formatPrice(0.00000000012)).toBe("$0.00000000012");
    expect(formatPrice(0.00000042)).not.toContain("e");
  });

  it("distinguishes genuine zero from null and non-finite values", () => {
    expect(formatPrice(0)).toBe("$0.00");
    expect(formatPrice(null)).toBe("—");
    expect(formatPrice(Number.NaN)).toBe("—");
    expect(formatPrice(Number.POSITIVE_INFINITY)).toBe("—");
  });
});

describe("formatDailyChange", () => {
  it("renders backend daily change percentages as-is with direction", () => {
    expect(formatDailyChange(0.287)).toEqual({ text: "+0.29%", direction: "up" });
    expect(formatDailyChange(-1.215)).toEqual({ text: "-1.22%", direction: "down" });
    expect(formatDailyChange(0)).toEqual({ text: "0.00%", direction: "flat" });
    expect(formatDailyChange(0.001)).toEqual({ text: "0.00%", direction: "flat" });
    expect(formatDailyChange(-0.001)).toEqual({ text: "0.00%", direction: "flat" });
    expect(formatDailyChange(null)).toEqual({ text: "—", direction: "missing" });
    expect(formatDailyChange(Number.NaN)).toEqual({ text: "—", direction: "missing" });
  });
});

describe("formatPriceTimestamp", () => {
  it("formats valid ISO UTC timestamps and returns em-dash for missing or invalid dates", () => {
    expect(formatPriceTimestamp("2026-12-29T21:03:48Z")).toBe("Dec 29, 21:03 UTC");
    expect(formatPriceTimestamp(null)).toBe("—");
    expect(formatPriceTimestamp("not-a-date")).toBe("—");
  });
});
