/**
 * lib/calc/volume.ts — proyeksi volume trip bulanan dengan churn cliff
 * (PRD 7.2). Pemilik: Dzulqarnain.
 * Q adalah satu-satunya float: laba dihitung dari Q mentah (belum
 * dibulatkan), nilai yang disimpan/ditampilkan 4 desimal (PRD 7.1).
 */

import type { RouteCostSnapshot } from '../schemas';

import { roundHalfUp } from './round';
import { exceedsContractCap } from './rate';

/** Asumsi sintetis penalti churn cliff (PRD 7.2; sensitivitas di A.5). */
export const CHURN_FIXED_PENALTY = 0.25;
export const CHURN_PER_EXCESS_POINT = 0.05;

/** Q disimpan 4 desimal, ditampilkan 1 desimal (PRD 7.1). */
export const TRIP_STORAGE_DECIMALS = 4;

/** Bulatkan Q untuk penyimpanan: 4 desimal. */
export function roundTripsForStorage(trips: number): number {
  const scale = 10 ** TRIP_STORAGE_DECIMALS;
  return roundHalfUp(trips * scale) / scale;
}

/**
 * Faktor churn cliff terhadap Q: (1 + ε × ΔT), dikali (1 − penalti) bila T
 * melewati batas kontrak dengan excess dalam poin persen. Parameter
 * `churnPenalty` hanya untuk uji sensitivitas Lampiran A.5; produksi selalu
 * memakai konstanta PRD.
 */
export function churnFactor(
  rate: number,
  oldRate: number,
  capBp: number,
  priceElasticity: number,
  churnPenalty?: number,
): number {
  const rateChange = (rate - oldRate) / oldRate;
  let factor = 1 + priceElasticity * rateChange;
  if (exceedsContractCap(rate, oldRate, capBp)) {
    const excessPoints = rateChange * 100 - capBp / 100;
    const penalty = churnPenalty ?? (CHURN_FIXED_PENALTY + CHURN_PER_EXCESS_POINT * excessPoints);
    factor *= 1 - penalty;
  }
  return factor;
}

/**
 * Q(T) = max(0, Q_awal × faktor churn). Hasil mentah — laba kotor dihitung
 * dari nilai ini, bukan dari versi yang sudah dibulatkan (PRD 7.1).
 */
export function projectedTrips(
  snapshot: Pick<RouteCostSnapshot, 'current_freight_rate' | 'max_rate_increase_bp' | 'price_elasticity' | 'monthly_trips_baseline'>,
  rate: number,
  churnPenalty?: number,
): number {
  const factor = churnFactor(
    rate,
    snapshot.current_freight_rate,
    snapshot.max_rate_increase_bp,
    snapshot.price_elasticity,
    churnPenalty,
  );
  return Math.max(0, snapshot.monthly_trips_baseline * factor);
}

/** Q(T) versi penyimpanan: dibulatkan 4 desimal (PRD 7.1). */
export function projectedTripsStored(
  snapshot: Pick<RouteCostSnapshot, 'current_freight_rate' | 'max_rate_increase_bp' | 'price_elasticity' | 'monthly_trips_baseline'>,
  rate: number,
): number {
  return roundTripsForStorage(projectedTrips(snapshot, rate));
}
