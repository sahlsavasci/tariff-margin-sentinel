/**
 * lib/calc/rate.ts — kandidat tarif, margin, dan kebijakan default
 * (PRD 7.2–7.3). Pemilik: Dzulqarnain.
 * Semua perbandingan persen memakai perkalian silang integer (PRD 7.1),
 * tanpa pembagian float.
 */

import type { OptionCode } from '../schemas';

import { roundHalfUp, roundToThousand } from './round';

/**
 * T_A `FULL_RECOVERY`: tarif terkecil kelipatan Rp1.000 yang memulihkan
 * margin minimum (dibulatkan ke atas, PRD 7.2):
 * ⌈(C_baru × 10000) / ((10000 − m_bp) × 1000)⌉ × 1000
 * = roundToThousand((C_baru × 10000) / (10000 − m_bp), 'up').
 */
export function fullRecoveryRate(costPerTrip: number, minMarginBp: number): number {
  return roundToThousand((costPerTrip * 10000) / (10000 - minMarginBp), 'up');
}

/**
 * T_B `CONTRACT_CAPPED`: tarif tertinggi kelipatan Rp1.000 yang masih dalam
 * batas kontrak (dibulatkan ke bawah, PRD 7.2):
 * ⌊(T_lama × (10000 + cap_bp)) / (10000 × 1000)⌋ × 1000.
 */
export function contractCappedRate(oldRate: number, maxIncreaseBp: number): number {
  return roundToThousand((oldRate * (10000 + maxIncreaseBp)) / 10000, 'down');
}

/**
 * Uji integer "melewati batas kontrak" (PRD 7.2 / 7.5):
 * (T − T_lama) × 10000 > cap_bp × T_lama. Persis di batas berarti tidak.
 */
export function exceedsContractCap(rate: number, oldRate: number, capBp: number): boolean {
  return (rate - oldRate) * 10000 > capBp * oldRate;
}

/** ΔT dalam basis poin: roundHalfUp((T − T_lama) / T_lama × 10000). */
export function rateChangeBp(rate: number, oldRate: number): number {
  return roundHalfUp(((rate - oldRate) / oldRate) * 10000);
}

/** GM dalam basis poin: roundHalfUp((T − C) / T × 10000). */
export function marginBp(rate: number, costPerTrip: number): number {
  return roundHalfUp(((rate - costPerTrip) / rate) * 10000);
}

/**
 * Kebijakan default deterministik (PRD 7.3): kenaikan terkecil yang
 * memulihkan margin minimum tanpa melanggar kontrak. `HOLD_CURRENT` tidak
 * pernah menjadi default — hanya dari override agen atau Reject manusia.
 */
export function defaultOption(
  fullRecoveryCandidate: number,
  oldRate: number,
  capBp: number,
): Exclude<OptionCode, 'HOLD_CURRENT'> {
  return exceedsContractCap(fullRecoveryCandidate, oldRate, capBp)
    ? 'CONTRACT_CAPPED'
    : 'FULL_RECOVERY';
}
