/**
 * lib/calc/evaluate.ts — evaluasi satu rute terhadap guncangan biaya
 * (PRD 7.2–7.5): tiga opsi tarif + default + metrik kondisi tertekan.
 * Pemilik: Dzulqarnain. Output mematuhi `RouteEvaluationSchema` (lib/schemas).
 * Fungsi bersama jalur agen dan fallback (PRD 7.3, AGENTS.md Bagian 5)
 * memakai modul ini, jangan menyalin rumusnya.
 */

import type { RouteCostSnapshot, RouteEvaluation, RouteOption, OptionCode } from '../schemas';

import type { ComponentShocksBp } from './cost';
import { baseCostPerTrip as sumBaseCost, shockedCostPerTrip as shockedCost } from './cost';
import {
  contractCappedRate,
  defaultOption,
  fullRecoveryRate,
  marginBp,
  rateChangeBp,
} from './rate';
import { deterministicRiskReasons } from './risk';
import { grossProfit, grossProfitAtBaseline } from './profit';
import { projectedTrips, projectedTripsStored } from './volume';

/**
 * Evaluasi satu rute. `shocks` dalam basis poin — konversi dari
 * `CostShockInput` sekali lewat `shocksToBp` di tepi (PRD 7.1).
 * `projected_trips` dibulatkan 4 desimal untuk penyimpanan, sedangkan
 * `monthly_gross_profit` dihitung dari Q mentah (PRD 7.1).
 */
export function evaluateRoute(
  snapshot: RouteCostSnapshot,
  shocks: ComponentShocksBp,
): RouteEvaluation {
  const oldRate = snapshot.current_freight_rate;
  const capBp = snapshot.max_rate_increase_bp;

  const baseCost = sumBaseCost(snapshot.costs);
  const stressedCost = shockedCost(snapshot.costs, shocks);

  const rateA = fullRecoveryRate(stressedCost, snapshot.min_margin_bp);
  const rateB = contractCappedRate(oldRate, capBp);
  const rateH = oldRate;
  const defaultOptionCode = defaultOption(rateA, oldRate, capBp);

  const baselineProfit = grossProfitAtBaseline(oldRate, baseCost, snapshot.monthly_trips_baseline);
  const stressedProfit = grossProfitAtBaseline(oldRate, stressedCost, snapshot.monthly_trips_baseline);

  const buildOption = (option: OptionCode, rate: number): RouteOption => {
    const trips = projectedTrips(snapshot, rate);
    const profit = grossProfit(rate, stressedCost, trips);
    return {
      option,
      rate,
      rate_change_bp: rateChangeBp(rate, oldRate),
      margin_bp: marginBp(rate, stressedCost),
      projected_trips: projectedTripsStored(snapshot, rate),
      monthly_gross_profit: profit,
      risk_reasons: deterministicRiskReasons({
        rate,
        old_rate: oldRate,
        cap_bp: capBp,
        min_margin_bp: snapshot.min_margin_bp,
        cost_per_trip: stressedCost,
        monthly_gross_profit: profit,
        stressed_monthly_gross_profit: stressedProfit,
      }),
    };
  };

  return {
    route_id: snapshot.route_id,
    projected_cost_per_trip: stressedCost,
    stressed_margin_bp: marginBp(oldRate, stressedCost),
    baseline_monthly_gross_profit: baselineProfit,
    stressed_monthly_gross_profit: stressedProfit,
    default_option: defaultOptionCode,
    options: [
      buildOption('FULL_RECOVERY', rateA),
      buildOption('CONTRACT_CAPPED', rateB),
      buildOption('HOLD_CURRENT', rateH),
    ],
  };
}
