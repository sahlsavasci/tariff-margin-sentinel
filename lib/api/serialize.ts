/**
 * lib/api/serialize.ts — mengubah baris database menjadi respons API (PRD 9.5).
 *
 * Persen disimpan sebagai basis poin dan dikirim sebagai desimal (`bp / 100`).
 * NUMERIC dari Supabase bisa datang sebagai string, jadi selalu lewat Number().
 * Margin dan laba memakai `lib/calc`; tidak ada rumus tarif di sini. Tanpa
 * import server, jadi tipe responsnya aman dipakai komponen client.
 */

import { grossProfit, marginBp } from '../calc';
import type {
  CostShockInput,
  DecisionAction,
  OptionCode,
  RiskLevel,
  RiskReasonCode,
  RouteOption,
  StagingStatus,
} from '../schemas';

type Numeric = number | string;

const pct = (bp: number) => bp / 100;

/* ---------------------------------- routes --------------------------------- */

export interface RouteRecord {
  route_id: string;
  route_name: string;
  service_type: string;
  client_name: string;
  client_tier: string;
  contract_renewal_date: string;
  relationship_notes: string;
  current_freight_rate: number;
  min_margin_bp: number;
  max_rate_increase_bp: number;
  price_elasticity: Numeric;
  monthly_trips_baseline: number;
}

export interface RouteCostRecord {
  route_id: string;
  base_fuel_cost: number;
  toll_and_port_cost: number;
  driver_and_maintenance_cost: number;
  other_variable_cost: number;
}

export function buildRoutesResponse(
  routes: readonly RouteRecord[],
  costs: readonly RouteCostRecord[],
  pendingApprovals: number,
) {
  const costByRoute = new Map(costs.map((cost) => [cost.route_id, cost]));
  let marginBpSum = 0;
  let profitSum = 0;

  const items = routes.map((route) => {
    const cost = costByRoute.get(route.route_id);
    if (!cost) throw new Error(`Biaya aktif untuk ${route.route_id} tidak ditemukan.`);
    const totalCost =
      cost.base_fuel_cost +
      cost.toll_and_port_cost +
      cost.driver_and_maintenance_cost +
      cost.other_variable_cost;
    const margin = marginBp(route.current_freight_rate, totalCost);
    marginBpSum += margin;
    profitSum += grossProfit(route.current_freight_rate, totalCost, route.monthly_trips_baseline);

    return {
      route_id: route.route_id,
      route_name: route.route_name,
      service_type: route.service_type,
      client_name: route.client_name,
      client_tier: route.client_tier,
      contract_renewal_date: route.contract_renewal_date,
      relationship_notes: route.relationship_notes,
      current_freight_rate: route.current_freight_rate,
      min_margin_pct: pct(route.min_margin_bp),
      max_rate_increase_pct: pct(route.max_rate_increase_bp),
      price_elasticity: Number(route.price_elasticity),
      monthly_trips_baseline: route.monthly_trips_baseline,
      costs: {
        base_fuel_cost: cost.base_fuel_cost,
        toll_and_port_cost: cost.toll_and_port_cost,
        driver_and_maintenance_cost: cost.driver_and_maintenance_cost,
        other_variable_cost: cost.other_variable_cost,
        total_base_cost: totalCost,
      },
      current_gross_margin_pct: pct(margin),
    };
  });

  return {
    kpis: {
      total_routes: items.length,
      // Rata-rata sederhana antarrute, satu desimal (contoh PRD 9.5: 26,8).
      avg_gross_margin_pct: items.length ? Math.round(marginBpSum / items.length / 10) / 10 : 0,
      total_monthly_gross_profit: profitSum,
      pending_approvals_count: pendingApprovals,
    },
    routes: items,
  };
}
export type RoutesResponse = ReturnType<typeof buildRoutesResponse>;

/* --------------------------------- staging --------------------------------- */

interface StagingShared {
  staging_id: string;
  batch_id: string;
  simulation_id: string;
  route_id: string;
  cost_shocks: CostShockInput;
  default_option: OptionCode;
  selected_option: OptionCode;
  is_agent_override: boolean;
  evaluated_options: RouteOption[];
  old_rate: number;
  projected_cost_per_trip: number;
  proposed_rate: number;
  baseline_monthly_trips: number;
  baseline_monthly_gross_profit: number;
  stressed_monthly_gross_profit: number;
  projected_monthly_gross_profit: number;
  risk_level: RiskLevel;
  risk_reasons: RiskReasonCode[];
  rationale_template: string | null;
  agent_note: string | null;
  agent_note_rejected: boolean;
  status: StagingStatus;
  created_at: string;
  resolved_at: string | null;
}

export interface StagingRecord extends StagingShared {
  stressed_margin_bp: number;
  proposed_margin_bp: number;
  rate_change_bp: number;
  projected_monthly_trips: Numeric;
}

export interface StagingItem extends StagingShared {
  stressed_margin_pct: number;
  proposed_margin_pct: number;
  rate_change_pct: number;
  projected_monthly_trips: number;
}

export function toStagingItem(row: StagingRecord): StagingItem {
  const { stressed_margin_bp, proposed_margin_bp, rate_change_bp, ...rest } = row;
  return {
    ...rest,
    stressed_margin_pct: pct(stressed_margin_bp),
    proposed_margin_pct: pct(proposed_margin_bp),
    rate_change_pct: pct(rate_change_bp),
    projected_monthly_trips: Number(row.projected_monthly_trips),
  };
}

/* -------------------------------- audit_logs ------------------------------- */

interface AuditShared {
  log_id: string;
  staging_id: string;
  batch_id: string;
  simulation_id: string;
  route_id: string;
  cost_shocks: CostShockInput;
  decision_action: DecisionAction;
  default_option: OptionCode;
  selected_option: OptionCode;
  is_agent_override: boolean;
  old_rate: number;
  final_rate: number;
  final_monthly_gross_profit: number;
  final_risk_reasons: RiskReasonCode[];
  agent_note: string | null;
  decision_maker: string;
  decision_notes: string | null;
  decided_at: string;
}

export interface AuditRecord extends AuditShared {
  final_margin_bp: number;
  final_projected_trips: Numeric;
}

export interface AuditItem extends AuditShared {
  route_name: string | null;
  client_name: string | null;
  final_margin_pct: number;
  final_projected_trips: number;
}

export function toAuditItem(
  row: AuditRecord,
  route: Pick<RouteRecord, 'route_name' | 'client_name'> | undefined,
): AuditItem {
  const { final_margin_bp, ...rest } = row;
  return {
    ...rest,
    route_name: route?.route_name ?? null,
    client_name: route?.client_name ?? null,
    final_margin_pct: pct(final_margin_bp),
    final_projected_trips: Number(row.final_projected_trips),
  };
}
