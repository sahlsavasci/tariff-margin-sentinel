/**
 * lib/calc/curve.ts — kurva laba vs tarif untuk UI (PRD 7.2).
 * Pemilik: Dzulqarnain. Dipakai server (data awal) dan client (pratinjau
 * Adjust) lewat modul yang sama — dilarang menyalin perhitungannya ke komponen.
 */

import type { RouteCostSnapshot } from '../schemas';

import { grossProfit } from './profit';
import { projectedTrips, projectedTripsStored } from './volume';

export interface ProfitCurvePoint {
  rate: number;
  projected_trips: number;
  monthly_gross_profit: number;
}

export interface CandidateRates {
  full_recovery: number;
  contract_capped: number;
  hold_current: number;
}

/**
 * Titik kurva dari T_lama sampai ⌈T_lama × 1,10⌉ dengan langkah
 * max(1000, ⌈(0,10 × T_lama) / 60 / 1000⌉ × 1000), ditambah titik T_A, T_B,
 * T_H (PRD 7.2). Hasil terurut naik dan bebas duplikat.
 */
export function profitCurve(
  snapshot: Pick<RouteCostSnapshot, 'current_freight_rate' | 'max_rate_increase_bp' | 'price_elasticity' | 'monthly_trips_baseline'>,
  stressedCostPerTrip: number,
  candidates: CandidateRates,
): ProfitCurvePoint[] {
  const oldRate = snapshot.current_freight_rate;
  const endpoint = Math.ceil(oldRate * 1.1);
  const step = Math.max(1000, Math.ceil((0.1 * oldRate) / 60 / 1000) * 1000);

  const rates = new Set<number>();
  for (let rate = oldRate; rate <= endpoint; rate += step) {
    rates.add(rate);
  }
  rates.add(endpoint);
  rates.add(candidates.full_recovery);
  rates.add(candidates.contract_capped);
  rates.add(candidates.hold_current);

  return [...rates]
    .sort((a, b) => a - b)
    .map((rate) => ({
      rate,
      projected_trips: projectedTripsStored(snapshot, rate),
      monthly_gross_profit: grossProfit(rate, stressedCostPerTrip, projectedTrips(snapshot, rate)),
    }));
}
