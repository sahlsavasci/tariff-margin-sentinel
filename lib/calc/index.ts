/**
 * lib/calc — satu-satunya sumber rumus (AGENTS.md Bagian 2, invariant 3).
 * Pemilik: Dzulqarnain. Sumber aturan: docs/PRD.md Bagian 7 dan Lampiran A.
 *
 * Semua fungsi murni, tanpa I/O dan tanpa import server-only, sehingga aman
 * dipakai handler server maupun client (pratinjau Adjust, kurva laba).
 * Dilarang menyalin rumus ke komponen, API route, SQL, atau prompt.
 *
 * Konvensi angka (PRD 7.1): uang = integer Rupiah, persen = basis poin
 * integer, Q satu-satunya float (laba dari Q mentah, penyimpanan 4 desimal).
 * Konversi persen → bp dilakukan sekali lewat `shocksToBp` di tepi.
 */

export { percentToBasisPoints, roundHalfUp, roundToThousand } from './round';
export { baseCostPerTrip, shocksToBp, shockedCostPerTrip } from './cost';
export type { ComponentShocksBp } from './cost';
export {
  contractCappedRate,
  defaultOption,
  exceedsContractCap,
  fullRecoveryRate,
  marginBp,
  rateChangeBp,
} from './rate';
export {
  CHURN_FIXED_PENALTY,
  CHURN_PER_EXCESS_POINT,
  TRIP_STORAGE_DECIMALS,
  churnFactor,
  projectedTrips,
  projectedTripsStored,
  roundTripsForStorage,
} from './volume';
export { grossProfit, grossProfitAtBaseline } from './profit';
export { deterministicRiskReasons } from './risk';
export type { RiskAssessmentInput } from './risk';
export { evaluateRoute } from './evaluate';
export { profitCurve } from './curve';
export type { CandidateRates, ProfitCurvePoint } from './curve';
