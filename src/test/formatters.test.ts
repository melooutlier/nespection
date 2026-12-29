import { describe, expect, it } from "vitest";
import {
  createIdempotencyKey,
  formatCurrencyMT,
  formatDayHeaderPt,
  formatMonthYearPt,
  formatWeekRangePt,
  getInitials,
  pluralizePt,
} from "@/lib/formatters";

describe("formatters", () => {
  it("formats MT currency consistently with two decimals and MT suffix", () => {
    expect(formatCurrencyMT(0)).toContain("0,00 MT");
    expect(formatCurrencyMT(1234.5)).toMatch(/1[\s.,\u00a0\u202f]234,50 MT/);
    expect(formatCurrencyMT(null)).toContain("0,00 MT");
    expect(formatCurrencyMT(Number.NaN)).toContain("0,00 MT");
  });

  it("pluralizes Portuguese nouns properly", () => {
    expect(pluralizePt(0, "cliente")).toBe("0 clientes");
    expect(pluralizePt(1, "cliente")).toBe("1 cliente");
    expect(pluralizePt(3, "cliente")).toBe("3 clientes");
    expect(pluralizePt(1, "subzona", "subzonas")).toBe("1 subzona");
    expect(pluralizePt(2, "subzona", "subzonas")).toBe("2 subzonas");
  });

  it("formats Portuguese calendar titles with lowercase preposition 'de'", () => {
    expect(formatMonthYearPt(new Date(2026, 11, 15))).toBe("Dezembro de 2026");
    expect(formatWeekRangePt(new Date(2026, 11, 7), new Date(2026, 11, 13))).toBe(
      "07–13 de dez de 2026",
    );
    expect(formatDayHeaderPt(new Date(2026, 11, 29))).toBe("Terça-feira, 29 de dezembro de 2026");
  });

  it("computes uppercase initials safely", () => {
    expect(getInitials("Missao Rock")).toBe("MR");
    expect(getInitials("Zimpeto")).toBe("ZI");
    expect(getInitials("   ")).toBe("CL");
  });

  it("generates unique idempotency keys with prefix", () => {
    const a = createIdempotencyKey("ord");
    const b = createIdempotencyKey("ord");
    expect(a.startsWith("ord_")).toBe(true);
    expect(a).not.toBe(b);
  });
});
