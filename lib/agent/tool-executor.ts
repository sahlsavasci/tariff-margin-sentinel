/**
 * Handler deterministik untuk tiga tool agen (PRD 9.1). Deklarasi tool
 * (`AGENT_TOOL_DECLARATIONS`) tetap di `lib/agent/tools.ts`; berkas ini
 * menyediakan executor yang dipasang ke loop agen maupun jalur fallback.
 * Bentuknya struktural agar cocok dengan `AgentToolExecutor` di
 * `lib/agent/loop.ts`.
 *
 * Hanya tiga operasi: baca rute, evaluasi + simpan simulations, dan simpan
 * staging lewat builder bersama. Tidak ada tool tulis `routes`/`audit_logs`.
 */

import type {
  CostShockInput,
  CreateStagingRateProposalArgs,
  EvaluateRouteOptionsArgs,
  GetRouteCostDataArgs,
} from '../schemas';

import { AgentToolError } from './errors';
import { evaluateAndSaveSimulation, filterRoutes } from './evaluate';
import type { AgentDataStore, RouteCostContext } from './ports';
import { createStagingProposal, type StagingNoteContext } from './staging';

export interface AgentToolResult {
  summary: string;
  data: unknown;
}

export interface EvaluateRouteOptionsResult extends AgentToolResult {
  simulationId: string;
  costShocks: CostShockInput;
  routeFilter?: string;
}

export interface CreateStagingRateProposalResult extends AgentToolResult {
  simulationId: string;
  lowRiskCount: number;
  highRiskCount: number;
}

export type StagingToolContext = StagingNoteContext;

export interface ToolExecutor {
  getRouteCostData(args: GetRouteCostDataArgs): Promise<AgentToolResult>;
  evaluateRouteOptions(args: EvaluateRouteOptionsArgs): Promise<EvaluateRouteOptionsResult>;
  createStagingRateProposal(
    args: CreateStagingRateProposalArgs,
    context: StagingToolContext,
  ): Promise<CreateStagingRateProposalResult>;
}

export interface CreateToolExecutorOptions {
  store: AgentDataStore;
  runId: string;
  batchId: string;
}

function routeDataForTool(context: RouteCostContext) {
  return {
    route_id: context.route_id,
    route_name: context.route_name,
    service_type: context.service_type,
    client_name: context.client_name,
    client_tier: context.client_tier,
    contract_renewal_date: context.contract_renewal_date,
    relationship_notes: context.relationship_notes,
    current_freight_rate: context.current_freight_rate,
    min_margin_bp: context.min_margin_bp,
    max_rate_increase_bp: context.max_rate_increase_bp,
    price_elasticity: context.price_elasticity,
    monthly_trips_baseline: context.monthly_trips_baseline,
    costs: context.costs,
  };
}

export function createToolExecutor(options: CreateToolExecutorOptions): ToolExecutor {
  const { store, runId, batchId } = options;

  return {
    async getRouteCostData(args: GetRouteCostDataArgs): Promise<AgentToolResult> {
      let contexts: RouteCostContext[];
      try {
        contexts = await store.listRouteCostContexts();
      } catch (error) {
        // Biarkan loop memetakan kegagalan DB ke AGENT_UNAVAILABLE.
        throw new Error(
          `Gagal membaca data rute: ${error instanceof Error ? error.message : String(error)}`,
          { cause: error },
        );
      }
      const filtered = filterRoutes(contexts, args.route_filter);
      if (filtered.length === 0) {
        throw new AgentToolError(
          args.route_filter
            ? `Tidak ada rute yang cocok dengan filter "${args.route_filter}".`
            : 'Data rute kosong; seed rute belum dijalankan.',
        );
      }
      return {
        summary: `Data biaya ${filtered.length} rute tersedia.`,
        data: filtered.map(routeDataForTool),
      };
    },

    async evaluateRouteOptions(
      args: EvaluateRouteOptionsArgs,
    ): Promise<EvaluateRouteOptionsResult> {
      const evaluated = await evaluateAndSaveSimulation({
        store,
        runId,
        costShocks: args.cost_shocks,
        routeFilter: args.route_filter,
      });
      return {
        summary: `Evaluasi ${evaluated.evaluations.length} rute disimpan pada simulasi ${evaluated.simulationId}.`,
        data: {
          simulation_id: evaluated.simulationId,
          cost_shocks: evaluated.costShocks,
          route_filter: evaluated.routeFilter ?? null,
          routes: evaluated.evaluations.map((evaluation) => ({
            route_id: evaluation.route_id,
            projected_cost_per_trip: evaluation.projected_cost_per_trip,
            stressed_margin_bp: evaluation.stressed_margin_bp,
            baseline_monthly_gross_profit: evaluation.baseline_monthly_gross_profit,
            stressed_monthly_gross_profit: evaluation.stressed_monthly_gross_profit,
            default_option: evaluation.default_option,
            options: evaluation.options,
          })),
        },
        simulationId: evaluated.simulationId,
        costShocks: evaluated.costShocks,
        ...(evaluated.routeFilter !== undefined ? { routeFilter: evaluated.routeFilter } : {}),
      };
    },

    async createStagingRateProposal(
      args: CreateStagingRateProposalArgs,
      context: StagingToolContext,
    ): Promise<CreateStagingRateProposalResult> {
      const result = await createStagingProposal({
        store,
        runId,
        batchId,
        args,
        context,
      });
      return {
        summary:
          `Usulan ${result.stagingCount} rute disimpan: ` +
          `${result.lowRiskCount} LOW_RISK dan ${result.highRiskCount} HIGH_RISK.`,
        data: {
          simulation_id: result.simulationId,
          saved_count: result.stagingCount,
          low_risk_count: result.lowRiskCount,
          high_risk_count: result.highRiskCount,
          per_route: Object.entries(result.riskByRoute).map(([route_id, risk_level]) => ({
            route_id,
            risk_level,
          })),
        },
        simulationId: result.simulationId,
        lowRiskCount: result.lowRiskCount,
        highRiskCount: result.highRiskCount,
      };
    },
  };
}
