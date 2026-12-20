import { describe, expect, it } from "vitest";
import { fmtMoney, fmtShortDate } from "../src/lib/format";

describe("web formatters & UI helpers", () => {
  it("formats positive and negative cents cleanly in Spanish locale", () => {
    expect(fmtMoney(182_000)).toContain("1.820,00");
    expect(fmtMoney(-45_000)).toMatch(/^-\$450,00/);
  });

  it("formats YYYY-MM-DD dates into readable Spanish short labels", () => {
    expect(fmtShortDate("2026-12-25")).toBe("25 dic");
    expect(fmtShortDate("2026-01-05T10:00:00.000Z")).toBe("5 ene");
  });
});
