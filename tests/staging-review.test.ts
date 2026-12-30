import { describe, expect, it } from "vitest";
import { getDashboardData, getPendingStaging } from "@/components/dashboard/data";
import { decisionErrors, previewAdjust, stagingCurve, toSnapshot } from "@/components/dashboard/staging-review";

const { routes } = getDashboardData();
const staging = getPendingStaging();
const pair = (id: string) => {
  const item = staging.find((s) => s.route_id === id)!;
  return { item, snapshot: toSnapshot(item, routes.find((r) => r.route_id === id)!) };
};
const rt01 = pair("RT-01");

const draft = { action: "ADJUSTED" as const, rate: "4.770.000", maker: "Ray", notes: "Dibahas dengan klien." };

describe("previewAdjust", () => {
  it("RT-01 di Rp4.770.000 sama dengan PRD A.4", () => {
    const result = previewAdjust(rt01.item, rt01.snapshot, 4_770_000);
    expect(result).toMatchObject({ rate_change_bp: 600, margin_bp: 2416, monthly_gross_profit: 30_721_040 });
    expect(result.projected_trips).toBeCloseTo(26.656, 4);
    expect(result.risk_reasons).toEqual([
      "EXCEEDS_CONTRACT_CAP",
      "RATE_CHANGE_EXCEEDS_5_PCT",
      "BELOW_MIN_MARGIN_TARGET",
      "PROFIT_WORSE_THAN_NO_ACTION",
    ]);
  });

  // Rp4.824.000 membedakan trip mentah (29.107.343) dari trip yang dibulatkan (29.107.295).
  it("pratinjau pada tarif tiap opsi sama dengan angka staging, untuk semua rute", () => {
    for (const { route_id } of staging) {
      const { item, snapshot } = pair(route_id);
      for (const o of item.evaluated_options) {
        const result = previewAdjust(item, snapshot, o.rate);
        expect(result.monthly_gross_profit, `${route_id} ${o.option}`).toBe(o.monthly_gross_profit);
        expect(result.margin_bp, `${route_id} ${o.option}`).toBe(o.margin_bp);
        expect(result.risk_reasons, `${route_id} ${o.option}`).toEqual(o.risk_reasons);
      }
    }
  });
});

describe("stagingCurve", () => {
  it("memuat titik A, B, dan H dengan laba yang sama dengan tabel opsi", () => {
    for (const { route_id } of staging) {
      const { item, snapshot } = pair(route_id);
      const profitAt = new Map(stagingCurve(item, snapshot).map((p) => [p.rate, p.monthly_gross_profit]));
      for (const o of item.evaluated_options) expect(profitAt.get(o.rate), route_id).toBe(o.monthly_gross_profit);
    }
  });
});

describe("decisionErrors", () => {
  const none = { rate: undefined, maker: undefined, notes: undefined };

  it("positive control: Adjust lengkap diterima, dengan atau tanpa Rp", () => {
    expect(decisionErrors(rt01.item, draft)).toEqual(none);
    expect(decisionErrors(rt01.item, { ...draft, rate: "Rp4770000" })).toEqual(none);
  });

  it("AC-04: Adjust tanpa catatan ditolak", () => {
    expect(decisionErrors(rt01.item, { ...draft, notes: "" }).notes).toBe("Catatan wajib diisi, minimal 10 karakter.");
    expect(decisionErrors(rt01.item, { ...draft, notes: "          " }).notes).toBeDefined();
  });

  it("catatan wajib untuk Approve HIGH_RISK, opsional untuk Approve LOW_RISK", () => {
    const approve = { ...draft, action: "APPROVED" as const, notes: "" };
    expect(decisionErrors(rt01.item, approve).notes).toBeDefined();
    expect(decisionErrors(pair("RT-04").item, approve)).toEqual(none);
    expect(decisionErrors(pair("RT-04").item, { ...approve, action: "REJECTED" }).notes).toBeDefined();
  });

  it("AC-15: nama penyetuju kurang dari 3 karakter ditolak", () => {
    expect(decisionErrors(rt01.item, { ...draft, maker: "" }).maker).toBe("Nama penyetuju minimal 3 karakter.");
    expect(decisionErrors(rt01.item, { ...draft, maker: "ab " }).maker).toBeDefined();
  });

  it("batas tarif: bilangan bulat, kelipatan Rp1.000, di atas biaya, maksimal 115%", () => {
    const rate = (value: string) => decisionErrors(rt01.item, { ...draft, rate: value }).rate;
    expect(rate("4.770.000,5")).toContain("Rupiah bulat");
    expect(rate("4.770.500")).toContain("kelipatan Rp1.000");
    expect(rate("3.617.000")).toContain("di atas biaya per trip Rp3.617.500");
    expect(rate("3.618.000")).toBeUndefined();
    expect(rate("5.175.000")).toBeUndefined();
    expect(rate("5.176.000")).toContain("Rp5.175.000");
  });

  it("tarif tidak diperiksa untuk Approve dan Reject", () => {
    expect(decisionErrors(rt01.item, { ...draft, action: "REJECTED", rate: "" })).toEqual(none);
  });
});
