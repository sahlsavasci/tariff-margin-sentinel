/**
 * lib/calc/profit.ts — laba kotor bulanan (PRD 7.2). Pemilik: Dzulqarnain.
 * Uang = integer Rupiah; hasil roundHalfUp.
 */

import { roundHalfUp } from './round';

/**
 * Π(T) = roundHalfUp((T − C) × Q(T)). Untuk Π_awal/Π_tertekan, Q = Q_awal.
 * Trips harus Q mentah dari `projectedTrips`, bukan versi 4 desimal.
 */
export function grossProfit(rate: number, costPerTrip: number, trips: number): number {
  return roundHalfUp((rate - costPerTrip) * trips);
}

/** Π kondisi awal / tertekan pada T_lama dengan Q_awal. */
export function grossProfitAtBaseline(
  oldRate: number,
  costPerTrip: number,
  tripsBaseline: number,
): number {
  return grossProfit(oldRate, costPerTrip, tripsBaseline);
}
