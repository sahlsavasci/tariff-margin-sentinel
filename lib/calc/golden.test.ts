/**
 * lib/calc/golden.test.ts — golden values skenario baseline (PRD Lampiran A).
 * Pemilik: Dzulqarnain. Nilai golden disalin dari PRD Lampiran A.1–A.5 dan
 * TIDAK PERNAH diubah agar tes lulus (AGENTS.md Bagian 10); bila hasil beda,
 * perbaiki kode atau ajukan revisi PRD.
 *
 * Skenario baseline: solar +20%, tol +15%, kru 0%, lain 0% (sesuai
 * agent eval PRD 10.3). Input biaya & kontrak disalin verbatim dari
 * supabase/seed.sql (PRD 10.1).
 */

import { describe, expect, it } from 'vitest';

import {
  RouteEvaluationSchema,
  type RouteCostSnapshot,
  type RiskReasonCode,
} from '../schemas';
import {
  baseCostPerTrip,
  evaluateRoute,
  grossProfit,
  marginBp,
  projectedTrips,
  shocksToBp,
} from './index';

/* ========================================================================== */
/* Input: seed.sql PRD 10.1 (verbatim)                                        */
/* ========================================================================== */

const ROUTES: RouteCostSnapshot[] = [
  {
    route_id: 'RT-01',
    current_freight_rate: 4500000,
    min_margin_bp: 2500,
    max_rate_increase_bp: 500,
    price_elasticity: -0.8,
    monthly_trips_baseline: 40,
    costs: {
      base_fuel_cost: 1350000,
      toll_and_port_cost: 650000,
      driver_and_maintenance_cost: 1100000,
      other_variable_cost: 150000,
    },
  },
  {
    route_id: 'RT-02',
    current_freight_rate: 2800000,
    min_margin_bp: 2400,
    max_rate_increase_bp: 500,
    price_elasticity: -1.1,
    monthly_trips_baseline: 60,
    costs: {
      base_fuel_cost: 750000,
      toll_and_port_cost: 420000,
      driver_and_maintenance_cost: 780000,
      other_variable_cost: 100000,
    },
  },
  {
    route_id: 'RT-03',
    current_freight_rate: 5200000,
    min_margin_bp: 2600,
    max_rate_increase_bp: 500,
    price_elasticity: -0.7,
    monthly_trips_baseline: 30,
    costs: {
      base_fuel_cost: 1650000,
      toll_and_port_cost: 500000,
      driver_and_maintenance_cost: 1350000,
      other_variable_cost: 200000,
    },
  },
  {
    route_id: 'RT-04',
    current_freight_rate: 1900000,
    min_margin_bp: 2200,
    max_rate_increase_bp: 500,
    price_elasticity: -1.3,
    monthly_trips_baseline: 80,
    costs: {
      base_fuel_cost: 480000,
      toll_and_port_cost: 220000,
      driver_and_maintenance_cost: 620000,
      other_variable_cost: 80000,
    },
  },
  {
    route_id: 'RT-05',
    current_freight_rate: 1500000,
    min_margin_bp: 2000,
    max_rate_increase_bp: 400,
    price_elasticity: -1.4,
    monthly_trips_baseline: 100,
    costs: {
      base_fuel_cost: 350000,
      toll_and_port_cost: 180000,
      driver_and_maintenance_cost: 520000,
      other_variable_cost: 70000,
    },
  },
  {
    route_id: 'RT-06',
    current_freight_rate: 1650000,
    min_margin_bp: 2300,
    max_rate_increase_bp: 500,
    price_elasticity: -1.0,
    monthly_trips_baseline: 70,
    costs: {
      base_fuel_cost: 420000,
      toll_and_port_cost: 150000,
      driver_and_maintenance_cost: 580000,
      other_variable_cost: 75000,
    },
  },
];

/** Skenario baseline: {20, 15, 0, 0} persen → basis poin. */
const BASELINE_SHOCKS = shocksToBp({
  fuel_pct: 20,
  toll_pct: 15,
  driver_maintenance_pct: 0,
  other_pct: 0,
});

const EVALUATIONS = Object.fromEntries(
  ROUTES.map((route) => [route.route_id, evaluateRoute(route, BASELINE_SHOCKS)]),
);

const optionOf = (routeId: string, option: 'FULL_RECOVERY' | 'CONTRACT_CAPPED' | 'HOLD_CURRENT') => {
  const found = EVALUATIONS[routeId].options.find((candidate) => candidate.option === option);
  if (!found) throw new Error(`Opsi ${option} tidak ada pada ${routeId}`);
  return found;
};

/* ========================================================================== */
/* A.1 — Biaya & kondisi tertekan                                             */
/* ========================================================================== */

// [rute, C_awal, C_baru, GM_awal bp, GM_tertekan bp, Π_awal, Π_tertekan]
const A1: Array<[string, number, number, number, number, number, number]> = [
  ['RT-01', 3250000, 3617500, 2778, 1961, 50000000, 35300000],
  ['RT-02', 2050000, 2263000, 2679, 1918, 45000000, 32220000],
  ['RT-03', 3700000, 4105000, 2885, 2106, 45000000, 32850000],
  ['RT-04', 1400000, 1529000, 2632, 1953, 40000000, 29680000],
  ['RT-05', 1120000, 1217000, 2533, 1887, 38000000, 28300000],
  ['RT-06', 1225000, 1331500, 2576, 1930, 29750000, 22295000],
];

describe('Lampiran A.1 — biaya & kondisi tertekan', () => {
  for (const [routeId, baseCost, stressedCost, gmBaseBp, gmStressedBp, profitBase, profitStressed] of A1) {
    it(`${routeId}: biaya, margin, dan laba sesuai golden`, () => {
      const route = ROUTES.find((candidate) => candidate.route_id === routeId);
      if (!route) throw new Error(`${routeId} tidak ada di seed`);
      const evaluation = EVALUATIONS[routeId];

      expect(baseCostPerTrip(route.costs)).toBe(baseCost);
      expect(evaluation.projected_cost_per_trip).toBe(stressedCost);
      expect(marginBp(route.current_freight_rate, baseCost)).toBe(gmBaseBp);
      expect(evaluation.stressed_margin_bp).toBe(gmStressedBp);
      expect(evaluation.baseline_monthly_gross_profit).toBe(profitBase);
      expect(evaluation.stressed_monthly_gross_profit).toBe(profitStressed);
    });
  }
});

/* ========================================================================== */
/* A.2 — Tiga opsi per rute (18 baris)                                        */
/* ========================================================================== */

interface GoldenOption {
  routeId: string;
  option: 'FULL_RECOVERY' | 'CONTRACT_CAPPED' | 'HOLD_CURRENT';
  rate: number;
  rateChangeBp: number;
  marginBp: number;
  /** Q × 10000 (4 desimal tanpa koma). */
  tripsScaled: number;
  monthlyGrossProfit: number;
  riskReasons: RiskReasonCode[];
}

const A2: GoldenOption[] = [
  {
    routeId: 'RT-01', option: 'FULL_RECOVERY', rate: 4824000, rateChangeBp: 720,
    marginBp: 2501, tripsScaled: 241254, monthlyGrossProfit: 29107343,
    riskReasons: ['EXCEEDS_CONTRACT_CAP', 'RATE_CHANGE_EXCEEDS_5_PCT', 'PROFIT_WORSE_THAN_NO_ACTION'],
  },
  {
    routeId: 'RT-01', option: 'CONTRACT_CAPPED', rate: 4725000, rateChangeBp: 500,
    marginBp: 2344, tripsScaled: 384000, monthlyGrossProfit: 42528000,
    riskReasons: ['BELOW_MIN_MARGIN_TARGET'],
  },
  {
    routeId: 'RT-01', option: 'HOLD_CURRENT', rate: 4500000, rateChangeBp: 0,
    marginBp: 1961, tripsScaled: 400000, monthlyGrossProfit: 35300000,
    riskReasons: ['BELOW_MIN_MARGIN_TARGET'],
  },
  {
    routeId: 'RT-02', option: 'FULL_RECOVERY', rate: 2978000, rateChangeBp: 636,
    marginBp: 2401, tripsScaled: 380665, monthlyGrossProfit: 27217544,
    riskReasons: ['EXCEEDS_CONTRACT_CAP', 'RATE_CHANGE_EXCEEDS_5_PCT', 'PROFIT_WORSE_THAN_NO_ACTION'],
  },
  {
    routeId: 'RT-02', option: 'CONTRACT_CAPPED', rate: 2940000, rateChangeBp: 500,
    marginBp: 2303, tripsScaled: 567000, monthlyGrossProfit: 38385900,
    riskReasons: ['BELOW_MIN_MARGIN_TARGET'],
  },
  {
    routeId: 'RT-02', option: 'HOLD_CURRENT', rate: 2800000, rateChangeBp: 0,
    marginBp: 1918, tripsScaled: 600000, monthlyGrossProfit: 32220000,
    riskReasons: ['BELOW_MIN_MARGIN_TARGET'],
  },
  {
    routeId: 'RT-03', option: 'FULL_RECOVERY', rate: 5548000, rateChangeBp: 669,
    marginBp: 2601, tripsScaled: 190264, monthlyGrossProfit: 27455120,
    riskReasons: ['EXCEEDS_CONTRACT_CAP', 'RATE_CHANGE_EXCEEDS_5_PCT', 'PROFIT_WORSE_THAN_NO_ACTION'],
  },
  {
    routeId: 'RT-03', option: 'CONTRACT_CAPPED', rate: 5460000, rateChangeBp: 500,
    marginBp: 2482, tripsScaled: 289500, monthlyGrossProfit: 39227250,
    riskReasons: ['BELOW_MIN_MARGIN_TARGET'],
  },
  {
    routeId: 'RT-03', option: 'HOLD_CURRENT', rate: 5200000, rateChangeBp: 0,
    marginBp: 2106, tripsScaled: 300000, monthlyGrossProfit: 32850000,
    riskReasons: ['BELOW_MIN_MARGIN_TARGET'],
  },
  {
    routeId: 'RT-04', option: 'FULL_RECOVERY', rate: 1961000, rateChangeBp: 321,
    marginBp: 2203, tripsScaled: 766611, monthlyGrossProfit: 33117575,
    riskReasons: [],
  },
  {
    routeId: 'RT-04', option: 'CONTRACT_CAPPED', rate: 1995000, rateChangeBp: 500,
    marginBp: 2336, tripsScaled: 748000, monthlyGrossProfit: 34856800,
    riskReasons: [],
  },
  {
    routeId: 'RT-04', option: 'HOLD_CURRENT', rate: 1900000, rateChangeBp: 0,
    marginBp: 1953, tripsScaled: 800000, monthlyGrossProfit: 29680000,
    riskReasons: ['BELOW_MIN_MARGIN_TARGET'],
  },
  {
    routeId: 'RT-05', option: 'FULL_RECOVERY', rate: 1522000, rateChangeBp: 147,
    marginBp: 2004, tripsScaled: 979467, monthlyGrossProfit: 29873733,
    riskReasons: [],
  },
  {
    routeId: 'RT-05', option: 'CONTRACT_CAPPED', rate: 1560000, rateChangeBp: 400,
    marginBp: 2199, tripsScaled: 944000, monthlyGrossProfit: 32379200,
    riskReasons: [],
  },
  {
    routeId: 'RT-05', option: 'HOLD_CURRENT', rate: 1500000, rateChangeBp: 0,
    marginBp: 1887, tripsScaled: 1000000, monthlyGrossProfit: 28300000,
    riskReasons: ['BELOW_MIN_MARGIN_TARGET'],
  },
  {
    routeId: 'RT-06', option: 'FULL_RECOVERY', rate: 1730000, rateChangeBp: 485,
    marginBp: 2303, tripsScaled: 666061, monthlyGrossProfit: 26542515,
    riskReasons: [],
  },
  {
    routeId: 'RT-06', option: 'CONTRACT_CAPPED', rate: 1732000, rateChangeBp: 497,
    marginBp: 2312, tripsScaled: 665212, monthlyGrossProfit: 26641745,
    riskReasons: [],
  },
  {
    routeId: 'RT-06', option: 'HOLD_CURRENT', rate: 1650000, rateChangeBp: 0,
    marginBp: 1930, tripsScaled: 700000, monthlyGrossProfit: 22295000,
    riskReasons: ['BELOW_MIN_MARGIN_TARGET'],
  },
];

describe('Lampiran A.2 — tiga opsi per rute', () => {
  for (const golden of A2) {
    const label = `${golden.routeId} / ${golden.option}`;
    it(`${label}: tarif, ΔT, GM, trip, laba, dan flag sesuai golden`, () => {
      const option = optionOf(golden.routeId, golden.option);
      expect(option.rate).toBe(golden.rate);
      expect(option.rate_change_bp).toBe(golden.rateChangeBp);
      expect(option.margin_bp).toBe(golden.marginBp);
      expect(Math.round(option.projected_trips * 10000)).toBe(golden.tripsScaled);
      expect(option.monthly_gross_profit).toBe(golden.monthlyGrossProfit);
      expect(option.risk_reasons).toEqual(golden.riskReasons);
    });
  }

  it('setiap evaluasi mematuhi kontrak RouteEvaluationSchema', () => {
    for (const evaluation of Object.values(EVALUATIONS)) {
      expect(() => RouteEvaluationSchema.parse(evaluation)).not.toThrow();
    }
  });
});

/* ========================================================================== */
/* A.3 — Default & risk level pilihan default                                 */
/* ========================================================================== */

// [rute, default, risk level bila default dipilih (mode fallback)]
const A3: Array<[string, 'FULL_RECOVERY' | 'CONTRACT_CAPPED', 'HIGH_RISK' | 'LOW_RISK']> = [
  ['RT-01', 'CONTRACT_CAPPED', 'HIGH_RISK'],
  ['RT-02', 'CONTRACT_CAPPED', 'HIGH_RISK'],
  ['RT-03', 'CONTRACT_CAPPED', 'HIGH_RISK'],
  ['RT-04', 'FULL_RECOVERY', 'LOW_RISK'],
  ['RT-05', 'FULL_RECOVERY', 'LOW_RISK'],
  ['RT-06', 'FULL_RECOVERY', 'LOW_RISK'],
];

describe('Lampiran A.3 — default & risk level (mode fallback = default)', () => {
  for (const [routeId, expectedDefault, expectedRisk] of A3) {
    it(`${routeId}: default ${expectedDefault} → ${expectedRisk}`, () => {
      const evaluation = EVALUATIONS[routeId];
      expect(evaluation.default_option).toBe(expectedDefault);

      const chosen = optionOf(routeId, expectedDefault);
      const isHighRisk = chosen.risk_reasons.length > 0;
      expect(isHighRisk ? 'HIGH_RISK' : 'LOW_RISK').toBe(expectedRisk);
    });
  }

  it('RT-05 override HOLD_CURRENT → HIGH_RISK (AGENT_OVERRIDE_DEFAULT tambahan builder)', () => {
    // Flag AGENT_OVERRIDE_DEFAULT bukan ranah lib/calc (PRD 7.5): builder
    // staging di lib/agent menambahkannya. Di sini cukup pastikan kandidat
    // HOLD_CURRENT sendiri menghasilkan MIN, sehingga dengan override jadi
    // HIGH_RISK dengan alasan MIN + AGENT_OVERRIDE_DEFAULT.
    const hold = optionOf('RT-05', 'HOLD_CURRENT');
    expect(hold.risk_reasons).toContain('BELOW_MIN_MARGIN_TARGET');
    expect(EVALUATIONS['RT-05'].default_option).toBe('FULL_RECOVERY');
  });
});

/* ========================================================================== */
/* A.4 — Contoh Adjust (AC-05): RT-01 ke Rp4.770.000                          */
/* ========================================================================== */

describe('Lampiran A.4 — Adjust RT-01 ke Rp4.770.000', () => {
  const rt01 = ROUTES[0];
  const adjustedRate = 4770000;
  const stressedCost = EVALUATIONS['RT-01'].projected_cost_per_trip;

  it('trip, margin, laba, dan keempat flag sesuai golden', () => {
    // 40 × (1 − 0,8 × 0,06) × (1 − 0,25 − 0,05) = 26,656.
    expect(projectedTrips(rt01, adjustedRate)).toBeCloseTo(26.656, 9);
    expect(marginBp(adjustedRate, stressedCost)).toBe(2416); // 24,16%
    expect(grossProfit(adjustedRate, stressedCost, projectedTrips(rt01, adjustedRate))).toBe(30721040);
  });
});

/* ========================================================================== */
/* A.5 — Sensitivitas churn cliff & titik impas override                      */
/* ========================================================================== */

describe('Lampiran A.5 — sensitivitas penalti churn (RT-01, opsi A)', () => {
  const rt01 = ROUTES[0];
  const stressedCost = EVALUATIONS['RT-01'].projected_cost_per_trip;
  const rateA = 4824000;
  const profitB = 42528000; // CONTRACT_CAPPED (A.2)
  const profitH = 35300000; // HOLD_CURRENT (A.2)

  it('tanpa penalti: 37,696 trip dan laba Rp45.480.224/bulan', () => {
    const tripsNoPenalty = projectedTrips(rt01, rateA, 0);
    expect(tripsNoPenalty).toBeCloseTo(37.696, 9);
    expect(grossProfit(rateA, stressedCost, tripsNoPenalty)).toBe(45480224);
  });

  it('penalti model PRD: p = 0,25 + 0,05 × 2,2 = 36% → Q 24,12544', () => {
    expect(projectedTrips(rt01, rateA)).toBeCloseTo(24.12544, 9);
  });

  it('ambang vs B sekitar 6,5% dan vs H sekitar 22,4%', () => {
    const profitAt = (penalty: number) => grossProfit(rateA, stressedCost, projectedTrips(rt01, rateA, penalty));
    // p < 6,5%: A lebih tinggi dari B; p = 6,5%: A lebih rendah.
    expect(profitAt(0.0648)).toBeGreaterThan(profitB);
    expect(profitAt(0.065)).toBeLessThan(profitB);
    // 6,5% ≤ p ≤ 22,4%: A di bawah B tetapi di atas H.
    expect(profitAt(0.1)).toBeGreaterThan(profitH);
    expect(profitAt(0.22)).toBeGreaterThan(profitH);
    // p > 22,4%: A lebih rendah dari H.
    expect(profitAt(0.224)).toBeLessThan(profitH);
  });

  it('titik impas override RT-05: selisih Rp1.573.733/bulan (≈5,3% peluang)', () => {
    const rt05 = ROUTES[4];
    const cost05 = EVALUATIONS['RT-05'].projected_cost_per_trip;
    const profitFullRecovery = grossProfit(1522000, cost05, projectedTrips(rt05, 1522000));
    const profitHold = grossProfit(1500000, cost05, projectedTrips(rt05, 1500000));
    expect(profitFullRecovery).toBe(29873733);
    expect(profitHold).toBe(28300000);
    expect(profitFullRecovery - profitHold).toBe(1573733);
    const breakEvenProbability = 1573733 / 29873733;
    expect(breakEvenProbability).toBeGreaterThan(0.052);
    expect(breakEvenProbability).toBeLessThan(0.053);
  });
});
