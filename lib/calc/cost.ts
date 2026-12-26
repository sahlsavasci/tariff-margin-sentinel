/**
 * lib/calc/cost.ts — biaya per trip awal dan setelah guncangan (PRD 7.2).
 * Pemilik: Dzulqarnain. Uang = integer Rupiah; guncangan = basis poin integer.
 */

import type { CostShockInput, RouteCostComponents } from '../schemas';

import { percentToBasisPoints, roundHalfUp } from './round';

/** Guncangan per komponen biaya dalam basis poin (2500 = +25,00%). */
export interface ComponentShocksBp {
  fuel_bp: number;
  toll_bp: number;
  driver_maintenance_bp: number;
  other_bp: number;
}

/**
 * Konversi `CostShockInput` (persen desimal) ke basis poin — dilakukan
 * tepat satu kali di tepi sesuai PRD 7.1, lalu semua rumus bekerja di bp.
 */
export function shocksToBp(shocks: CostShockInput): ComponentShocksBp {
  return {
    fuel_bp: percentToBasisPoints(shocks.fuel_pct),
    toll_bp: percentToBasisPoints(shocks.toll_pct),
    driver_maintenance_bp: percentToBasisPoints(shocks.driver_maintenance_pct),
    other_bp: percentToBasisPoints(shocks.other_pct),
  };
}

/** C_awal = C_solar + C_tol + C_kru + C_lain (PRD 7.2). */
export function baseCostPerTrip(costs: RouteCostComponents): number {
  return (
    costs.base_fuel_cost +
    costs.toll_and_port_cost +
    costs.driver_and_maintenance_cost +
    costs.other_variable_cost
  );
}

/**
 * C_baru = roundHalfUp(Σ Ck × (10000 + sk) / 10000) (PRD 7.2).
 * Penjumlahan dikali 10000 lebih dulu agar tetap di domain integer.
 */
export function shockedCostPerTrip(costs: RouteCostComponents, shocks: ComponentShocksBp): number {
  const scaled =
    costs.base_fuel_cost * (10000 + shocks.fuel_bp) +
    costs.toll_and_port_cost * (10000 + shocks.toll_bp) +
    costs.driver_and_maintenance_cost * (10000 + shocks.driver_maintenance_bp) +
    costs.other_variable_cost * (10000 + shocks.other_bp);
  return roundHalfUp(scaled / 10000);
}
