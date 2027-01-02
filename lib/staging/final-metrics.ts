/**
 * lib/staging/final-metrics.ts — metrik final untuk satu keputusan staging
 * (PRD 6 langkah 7, 7.5, 9.5). Pemilik: Sahl.
 *
 * Tidak ada rumus di sini: file ini hanya merangkai fungsi `lib/calc`
 * (AGENTS.md Bagian 2, invariant 3). Murni dan tanpa import server, jadi
 * pratinjau Adjust Tarif di client bisa memakai fungsi yang sama.
 *
 * AGENT_OVERRIDE_DEFAULT sengaja tidak ada: kode itu tidak berlaku pada
 * keputusan manusia (PRD 7.5).
 */

import {
  deterministicRiskReasons,
  grossProfit,
  marginBp,
  projectedTrips,
  roundTripsForStorage,
} from '../calc';
import type { DecideBody, RiskReasonCode, RouteCostSnapshot } from '../schemas';

/** Kolom `rate_staging` yang dibutuhkan (PRD 8.5). */
export interface StagingFigures {
  old_rate: number;
  proposed_rate: number;
  projected_cost_per_trip: number;
  baseline_monthly_trips: number;
  stressed_monthly_gross_profit: number;
}

/** Parameter kontrak rute yang dibutuhkan (PRD 8.1). */
export type RouteTerms = Pick<
  RouteCostSnapshot,
  'max_rate_increase_bp' | 'min_margin_bp' | 'price_elasticity'
>;

/** Bentuk `p_final_metrics` yang diterima RPC `resolve_staging_decision`. */
export interface FinalMetrics {
  final_rate: number;
  final_margin_bp: number;
  final_projected_trips: number;
  final_monthly_gross_profit: number;
  final_risk_reasons: RiskReasonCode[];
}

/** Metrik pada `rate`, dihitung terhadap tarif lama saat staging dibuat. */
export function computeFinalMetrics(
  rate: number,
  staging: StagingFigures,
  route: RouteTerms,
): FinalMetrics {
  const trips = projectedTrips(
    {
      current_freight_rate: staging.old_rate,
      max_rate_increase_bp: route.max_rate_increase_bp,
      price_elasticity: route.price_elasticity,
      monthly_trips_baseline: staging.baseline_monthly_trips,
    },
    rate,
  );
  // Laba dari trip mentah, bukan dari versi 4 desimal (PRD 7.1).
  const profit = grossProfit(rate, staging.projected_cost_per_trip, trips);

  return {
    final_rate: rate,
    final_margin_bp: marginBp(rate, staging.projected_cost_per_trip),
    final_projected_trips: roundTripsForStorage(trips),
    final_monthly_gross_profit: profit,
    final_risk_reasons: deterministicRiskReasons({
      rate,
      old_rate: staging.old_rate,
      cap_bp: route.max_rate_increase_bp,
      min_margin_bp: route.min_margin_bp,
      cost_per_trip: staging.projected_cost_per_trip,
      monthly_gross_profit: profit,
      stressed_monthly_gross_profit: staging.stressed_monthly_gross_profit,
    }),
  };
}

/** Tarif final per aksi: usulan, tarif Adjust, atau tarif lama bila ditolak. */
export function finalRateFor(
  body: Pick<DecideBody, 'action' | 'adjusted_rate'>,
  staging: StagingFigures,
): number {
  if (body.action === 'ADJUSTED') {
    if (body.adjusted_rate === undefined) throw new Error('adjusted_rate wajib untuk ADJUSTED.');
    return body.adjusted_rate;
  }
  return body.action === 'APPROVED' ? staging.proposed_rate : staging.old_rate;
}

/** Batas Adjust Tarif (PRD 9.5). Mengembalikan pesan galat, atau `null` bila sah. */
export function adjustedRateError(rate: number, staging: StagingFigures): string | null {
  if (rate <= staging.projected_cost_per_trip) {
    return 'adjusted_rate harus lebih besar dari biaya per trip setelah guncangan.';
  }
  if (rate * 100 > 115 * staging.old_rate) {
    return 'adjusted_rate maksimal 115% dari tarif lama.';
  }
  return null;
}
