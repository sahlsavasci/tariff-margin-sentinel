/**
 * Port data untuk CP-2 (evaluate, staging, tools). Implementasi produksi:
 * `createSupabaseAgentStore` di `lib/agent/supabase-store.ts` yang menerima
 * `supabaseAdmin` dari `lib/db/server.ts`. Unit test memakai implementasi
 * palsu in-memory sehingga tidak perlu Supabase.
 */

import type {
  CostShockInput,
  RiskLevel,
  RiskReasonCode,
  RouteCostComponents,
  RouteOption,
  StagingStatus,
} from '../schemas';

import type {
  SimulationResultsEnvelope,
  SimulationRecord,
} from './simulation-results';

export type { SimulationRecord };

/** Data rute + biaya aktif + konteks klien untuk tool get_route_cost_data. */
export interface RouteCostContext {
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
  price_elasticity: number;
  monthly_trips_baseline: number;
  costs: RouteCostComponents;
}

export interface SimulationInsert {
  simulation_id: string;
  run_id: string;
  cost_shocks: CostShockInput;
  results: SimulationResultsEnvelope;
}

export interface AgentRunBatch {
  run_id: string;
  batch_id: string;
}

export interface ExistingStagingRow {
  route_id: string;
  batch_id: string;
  risk_level: RiskLevel;
  status: StagingStatus;
}

/** Baris `rate_staging` siap insert (PRD 8.5). Kolom UUID/timestamp memakai default DB. */
export interface StagingInsertRow {
  batch_id: string;
  simulation_id: string;
  route_id: string;
  cost_shocks: CostShockInput;
  default_option: RouteOption['option'];
  selected_option: RouteOption['option'];
  is_agent_override: boolean;
  evaluated_options: RouteOption[];
  old_rate: number;
  projected_cost_per_trip: number;
  proposed_rate: number;
  stressed_margin_bp: number;
  proposed_margin_bp: number;
  rate_change_bp: number;
  baseline_monthly_trips: number;
  projected_monthly_trips: number;
  baseline_monthly_gross_profit: number;
  stressed_monthly_gross_profit: number;
  projected_monthly_gross_profit: number;
  risk_level: RiskLevel;
  risk_reasons: RiskReasonCode[];
  rationale_template: string;
  agent_note: string;
  agent_note_rejected: boolean;
  status: 'PENDING_APPROVAL';
}

export interface AgentDataStore {
  listRouteCostContexts(): Promise<RouteCostContext[]>;
  insertSimulation(input: SimulationInsert): Promise<void>;
  updateAgentRunSimulationId(runId: string, simulationId: string): Promise<void>;
  getSimulation(simulationId: string): Promise<SimulationRecord | null>;
  getAgentRun(runId: string): Promise<AgentRunBatch | null>;
  listStagingBySimulation(simulationId: string): Promise<ExistingStagingRow[]>;
  /** Distinct batch_id yang masih punya baris PENDING_APPROVAL. */
  listPendingStagingBatchIds(): Promise<string[]>;
  /** Hanya mengubah baris PENDING_APPROVAL milik batch_id yang diberikan. */
  supersedePendingStagingByBatchIds(batchIds: string[]): Promise<void>;
  insertRateStagingRows(rows: StagingInsertRow[]): Promise<void>;
}
