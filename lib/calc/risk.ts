/**
 * lib/calc/risk.ts — flag risiko deterministik (PRD 7.5). Pemilik: Dzulqarnain.
 * Semua kondisi memakai perkalian silang integer, tanpa pembagian float.
 * AGENT_OVERRIDE_DEFAULT BUKAN di sini: flag itu hanya berlaku untuk output
 * agen dan ditambahkan builder staging di lib/agent (bukan pada keputusan
 * manusia), dan RouteOptionSchema melarangnya di level opsi.
 */

import type { RiskReasonCode } from '../schemas';

import { exceedsContractCap } from './rate';

export interface RiskAssessmentInput {
  /** Tarif kandidat/hasil adjust (T). */
  rate: number;
  /** Tarif aktif saat ini (T_lama). */
  old_rate: number;
  /** Batas kenaikan kontrak (cap_bp). */
  cap_bp: number;
  /** Target margin minimum (m_bp). */
  min_margin_bp: number;
  /** Biaya per trip setelah guncangan (C_baru). */
  cost_per_trip: number;
  /** Laba kotor bulanan pada tarif T. */
  monthly_gross_profit: number;
  /** Laba kotor bulanan bila tarif ditahan (Π_tertekan). */
  stressed_monthly_gross_profit: number;
}

/** Empat flag deterministik, urut tabel PRD 7.5. */
export function deterministicRiskReasons(input: RiskAssessmentInput): RiskReasonCode[] {
  const reasons: RiskReasonCode[] = [];
  if (exceedsContractCap(input.rate, input.old_rate, input.cap_bp)) {
    reasons.push('EXCEEDS_CONTRACT_CAP');
  }
  if (Math.abs(input.rate - input.old_rate) * 10000 > 500 * input.old_rate) {
    reasons.push('RATE_CHANGE_EXCEEDS_5_PCT');
  }
  if ((input.rate - input.cost_per_trip) * 10000 < input.min_margin_bp * input.rate) {
    reasons.push('BELOW_MIN_MARGIN_TARGET');
  }
  if (input.monthly_gross_profit < input.stressed_monthly_gross_profit) {
    reasons.push('PROFIT_WORSE_THAN_NO_ACTION');
  }
  return reasons;
}
