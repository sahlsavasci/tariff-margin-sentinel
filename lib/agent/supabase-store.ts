/**
 * Implementasi produksi port `AgentDataStore` di atas Supabase service role.
 * Penerima client di-inject (biasanya `supabaseAdmin` dari `lib/db/server.ts`)
 * agar modul ini tidak membuat client baru dan tidak menyimpan secret.
 *
 * Tidak ada rumus atau aturan bisnis di sini; hanya query/insert/update.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

import type { RouteCostComponents, StagingStatus, RiskLevel } from '../schemas';

import type {
  AgentDataStore,
  AgentRunBatch,
  ExistingStagingRow,
  RouteCostContext,
  SimulationInsert,
  SimulationRecord,
  StagingInsertRow,
} from './ports';

function errorMessage(error: { message: string }): string {
  return error.message;
}

interface RouteRow {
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
}

interface CostRow {
  route_id: string;
  base_fuel_cost: number;
  toll_and_port_cost: number;
  driver_and_maintenance_cost: number;
  other_variable_cost: number;
}

interface StagingDbRow {
  route_id: string;
  batch_id: string;
  risk_level: RiskLevel;
  status: StagingStatus;
}

export function createSupabaseAgentStore(client: SupabaseClient): AgentDataStore {
  return {
    async listRouteCostContexts(): Promise<RouteCostContext[]> {
      const [routesResult, costsResult] = await Promise.all([
        client
          .from('routes')
          .select(
            'route_id, route_name, service_type, client_name, client_tier, contract_renewal_date, relationship_notes, current_freight_rate, min_margin_bp, max_rate_increase_bp, price_elasticity, monthly_trips_baseline',
          )
          .order('route_id'),
        client
          .from('route_costs')
          .select(
            'route_id, base_fuel_cost, toll_and_port_cost, driver_and_maintenance_cost, other_variable_cost',
          )
          .eq('is_active', true),
      ]);
      if (routesResult.error) {
        throw new Error(`Gagal membaca routes: ${errorMessage(routesResult.error)}`);
      }
      if (costsResult.error) {
        throw new Error(`Gagal membaca route_costs: ${errorMessage(costsResult.error)}`);
      }

      const routes = (routesResult.data ?? []) as unknown as RouteRow[];
      const costs = (costsResult.data ?? []) as unknown as CostRow[];
      const costByRoute = new Map<string, CostRow>();
      for (const cost of costs) costByRoute.set(cost.route_id, cost);

      return routes.map((route) => {
        const cost = costByRoute.get(route.route_id);
        if (!cost) {
          throw new Error(`Rute ${route.route_id} tidak memiliki baris route_costs aktif.`);
        }
        const components: RouteCostComponents = {
          base_fuel_cost: Number(cost.base_fuel_cost),
          toll_and_port_cost: Number(cost.toll_and_port_cost),
          driver_and_maintenance_cost: Number(cost.driver_and_maintenance_cost),
          other_variable_cost: Number(cost.other_variable_cost),
        };
        return {
          route_id: route.route_id,
          route_name: route.route_name,
          service_type: route.service_type,
          client_name: route.client_name,
          client_tier: route.client_tier,
          contract_renewal_date: route.contract_renewal_date,
          relationship_notes: route.relationship_notes,
          current_freight_rate: Number(route.current_freight_rate),
          min_margin_bp: Number(route.min_margin_bp),
          max_rate_increase_bp: Number(route.max_rate_increase_bp),
          price_elasticity: Number(route.price_elasticity),
          monthly_trips_baseline: Number(route.monthly_trips_baseline),
          costs: components,
        };
      });
    },

    async insertSimulation(input: SimulationInsert): Promise<void> {
      const { error } = await client.from('simulations').insert({
        simulation_id: input.simulation_id,
        run_id: input.run_id,
        cost_shocks: input.cost_shocks,
        results: input.results,
      });
      if (error) throw new Error(`Gagal insert simulations: ${errorMessage(error)}`);
    },

    async updateAgentRunSimulationId(runId: string, simulationId: string): Promise<void> {
      const { data, error } = await client
        .from('agent_runs')
        .update({ simulation_id: simulationId })
        .eq('run_id', runId)
        .select('run_id')
        .maybeSingle();
      if (error) throw new Error(`Gagal update agent_runs.simulation_id: ${errorMessage(error)}`);
      if (!data) throw new Error(`agent_runs ${runId} tidak ditemukan saat menautkan simulation_id.`);
    },

    async getSimulation(simulationId: string): Promise<SimulationRecord | null> {
      const { data, error } = await client
        .from('simulations')
        .select('simulation_id, run_id, cost_shocks, results, created_at')
        .eq('simulation_id', simulationId)
        .maybeSingle();
      if (error) throw new Error(`Gagal membaca simulations: ${errorMessage(error)}`);
      return (data as unknown as SimulationRecord | null) ?? null;
    },

    async getAgentRun(runId: string): Promise<AgentRunBatch | null> {
      const { data, error } = await client
        .from('agent_runs')
        .select('run_id, batch_id')
        .eq('run_id', runId)
        .maybeSingle();
      if (error) throw new Error(`Gagal membaca agent_runs: ${errorMessage(error)}`);
      return (data as unknown as AgentRunBatch | null) ?? null;
    },

    async listStagingBySimulation(simulationId: string): Promise<ExistingStagingRow[]> {
      const { data, error } = await client
        .from('rate_staging')
        .select('route_id, batch_id, risk_level, status')
        .eq('simulation_id', simulationId)
        .order('route_id');
      if (error) throw new Error(`Gagal membaca rate_staging: ${errorMessage(error)}`);
      return (data ?? []) as unknown as StagingDbRow[];
    },

    async listPendingStagingBatchIds(): Promise<string[]> {
      const { data, error } = await client
        .from('rate_staging')
        .select('batch_id')
        .eq('status', 'PENDING_APPROVAL');
      if (error) throw new Error(`Gagal membaca batch PENDING_APPROVAL: ${errorMessage(error)}`);
      const rows = (data ?? []) as unknown as Array<{ batch_id: string }>;
      return [...new Set(rows.map((row) => row.batch_id))].sort();
    },

    async supersedePendingStagingByBatchIds(batchIds: string[]): Promise<void> {
      if (batchIds.length === 0) return;
      const { error } = await client
        .from('rate_staging')
        .update({ status: 'SUPERSEDED', resolved_at: new Date().toISOString() })
        .in('batch_id', batchIds)
        .eq('status', 'PENDING_APPROVAL');
      if (error) throw new Error(`Gagal supersede rate_staging: ${errorMessage(error)}`);
    },

    async insertRateStagingRows(rows: StagingInsertRow[]): Promise<void> {
      if (rows.length === 0) return;
      // Satu panggilan insert = satu statement atomik di PostgreSQL.
      const { error } = await client.from('rate_staging').insert(rows);
      if (error) throw new Error(`Gagal insert rate_staging: ${errorMessage(error)}`);
    },
  };
}
