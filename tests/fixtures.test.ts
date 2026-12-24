import { describe, expect, it } from "vitest";
import data from "@/fixtures/routes.json";

// Semua angka di bawah disalin literal dari PRD (AC-01, 9.5, 10.1, Lampiran A.1).
// Dilarang menjumlah atau menghitung apa pun di sini (Invariant 3).

const AC01_KPIS = {
  total_routes: 6,
  avg_gross_margin_pct: 26.8,
  total_monthly_gross_profit: 247750000,
  pending_approvals_count: 0,
};

// [current_freight_rate (10.1), current_gross_margin_pct (A.1 GM awal),
//  total_base_cost (A.1 C_awal), max_rate_increase_pct (10.1 Cap)]
const PRD_TABLE: Record<string, [number, number, number, number]> = {
  "RT-01": [4500000, 27.78, 3250000, 5.0],
  "RT-02": [2800000, 26.79, 2050000, 5.0],
  "RT-03": [5200000, 28.85, 3700000, 5.0],
  "RT-04": [1900000, 26.32, 1400000, 5.0],
  "RT-05": [1500000, 25.33, 1120000, 4.0],
  "RT-06": [1650000, 25.76, 1225000, 5.0],
};

const PRD_95_RT01 = {
  route_id: "RT-01",
  route_name: "Semarang–Surabaya",
  service_type: "FTL",
  client_name: "PT Baja Pantura Logam",
  client_tier: "STANDARD",
  contract_renewal_date: "2027-06-30",
  relationship_notes:
    "Klien FTL lama, sensitif harga, membandingkan penawaran dua vendor lain setiap kuartal.",
  current_freight_rate: 4500000,
  min_margin_pct: 25.0,
  max_rate_increase_pct: 5.0,
  price_elasticity: -0.8,
  monthly_trips_baseline: 40,
  costs: {
    base_fuel_cost: 1350000,
    toll_and_port_cost: 650000,
    driver_and_maintenance_cost: 1100000,
    other_variable_cost: 150000,
    total_base_cost: 3250000,
  },
  current_gross_margin_pct: 27.78,
};

const isMoney = (v: unknown) => Number.isInteger(v);

describe("fixtures/routes.json", () => {
  it("6 rute RT-01..RT-06 berurutan dan kpis persis AC-01", () => {
    expect(data.routes.map((r) => r.route_id)).toEqual(["RT-01", "RT-02", "RT-03", "RT-04", "RT-05", "RT-06"]);
    expect(data.kpis).toEqual(AC01_KPIS);
  });

  it("tarif, GM awal, C_awal, dan cap sama dengan tabel PRD", () => {
    for (const r of data.routes) {
      const actual = [r.current_freight_rate, r.current_gross_margin_pct, r.costs.total_base_cost, r.max_rate_increase_pct];
      expect(actual, r.route_id).toEqual(PRD_TABLE[r.route_id]);
    }
  });

  it("semua nilai uang integer", () => {
    const money = [
      data.kpis.total_monthly_gross_profit,
      ...data.routes.flatMap((r) => [r.current_freight_rate, ...Object.values(r.costs)]),
    ];
    expect(money.filter((v) => !isMoney(v))).toEqual([]);
  });

  it("positive control: pemeriksa uang menolak pecahan", () => {
    expect(isMoney(4500000.5)).toBe(false);
    expect(isMoney(4500000)).toBe(true);
  });

  it("RT-01 identik dengan contoh JSON PRD 9.5", () => {
    expect(data.routes[0]).toStrictEqual(PRD_95_RT01);
  });
});
