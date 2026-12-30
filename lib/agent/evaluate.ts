/**
 * CP-2 — evaluasi rute deterministik + penyimpanan `simulations`
 * (PRD 6 langkah 4, 8.4, 9.1). Dipakai jalur agen dan fallback.
 *
 * Invariant: semua angka berasal dari `lib/calc` (`evaluateRoute`,
 * `shocksToBp`); modul ini tidak menyalin rumus. I/O lewat port `AgentDataStore`
 * agar unit test berjalan tanpa Supabase.
 */

import {
  evaluateRoute,
  shocksToBp,
} from '../calc';
import {
  EvaluateRouteOptionsArgsSchema,
  RouteCostSnapshotSchema,
  RouteEvaluationSchema,
  type CostShockInput,
  type RouteCostSnapshot,
  type RouteEvaluation,
} from '../schemas';

import { AgentInfraError, AgentToolError } from './errors';
import type { AgentDataStore, RouteCostContext } from './ports';
import {
  SIMULATION_SCHEMA_VERSION,
  SimulationResultsEnvelopeSchema,
  type SimulationResultsEnvelope,
  type SimulationRouteResult,
} from './simulation-results';

/** Filter PRD 9.1: cocok ke route_id, service_type, atau kata di route_name. */
export function filterRoutes<T extends Pick<RouteCostContext, 'route_id' | 'route_name' | 'service_type'>>(
  routes: readonly T[],
  routeFilter?: string,
): T[] {
  if (routeFilter === undefined) return [...routes];
  const needle = routeFilter.trim().toLowerCase();
  if (needle.length === 0) return [];
  return routes.filter((route) => {
    if (route.route_id.toLowerCase() === needle) return true;
    if (route.route_id.toLowerCase().includes(needle)) return true;
    if (route.service_type.toLowerCase().includes(needle)) return true;
    const words = route.route_name
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length > 0);
    return words.some((word) => word === needle || word.includes(needle));
  });
}

export function toRouteCostSnapshot(context: RouteCostContext): RouteCostSnapshot {
  const parsed = RouteCostSnapshotSchema.safeParse({
    route_id: context.route_id,
    current_freight_rate: context.current_freight_rate,
    min_margin_bp: context.min_margin_bp,
    max_rate_increase_bp: context.max_rate_increase_bp,
    price_elasticity: context.price_elasticity,
    monthly_trips_baseline: context.monthly_trips_baseline,
    costs: context.costs,
  });
  if (!parsed.success) {
    throw new AgentInfraError(
      `Data rute ${context.route_id} tidak sesuai RouteCostSnapshotSchema: ` +
        parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '),
    );
  }
  return parsed.data;
}

/** Evaluasi murni: snapshot + input persen → envelope `simulations.results`. */
export function buildSimulationResults(
  snapshots: readonly RouteCostSnapshot[],
  costShocks: CostShockInput,
): SimulationResultsEnvelope {
  if (snapshots.length === 0) {
    throw new AgentToolError('Tidak ada rute untuk dievaluasi.');
  }
  const shocksBp = shocksToBp(costShocks);

  const routes: SimulationRouteResult[] = snapshots.map((snapshot) => {
    const evaluation = RouteEvaluationSchema.parse(evaluateRoute(snapshot, shocksBp));
    return {
      evaluation,
      old_rate: snapshot.current_freight_rate,
      baseline_monthly_trips: snapshot.monthly_trips_baseline,
      min_margin_bp: snapshot.min_margin_bp,
      max_rate_increase_bp: snapshot.max_rate_increase_bp,
    };
  });

  return SimulationResultsEnvelopeSchema.parse({
    schema_version: SIMULATION_SCHEMA_VERSION,
    routes,
  });
}

export function makeSimulationId(): string {
  return `sim-${crypto.randomUUID()}`;
}

export interface EvaluateAndSaveOptions {
  store: AgentDataStore;
  runId: string;
  costShocks: CostShockInput;
  routeFilter?: string;
  createSimulationId?: () => string;
}

export interface EvaluateAndSaveResult {
  simulationId: string;
  costShocks: CostShockInput;
  routeFilter?: string;
  evaluations: RouteEvaluation[];
  results: SimulationResultsEnvelope;
}

function formatZodIssues(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>): string {
  return issues
    .map((issue) => `${issue.path.map(String).join('.') || 'argumen'}: ${issue.message}`)
    .join('; ');
}

/**
 * Validasi argumen → baca rute + biaya aktif → filter → evaluasi → simpan
 * `simulations` → tautkan `agent_runs.simulation_id`.
 */
export async function evaluateAndSaveSimulation(
  options: EvaluateAndSaveOptions,
): Promise<EvaluateAndSaveResult> {
  const { store, runId } = options;

  const parsedArgs = EvaluateRouteOptionsArgsSchema.safeParse({
    cost_shocks: options.costShocks,
    ...(options.routeFilter !== undefined ? { route_filter: options.routeFilter } : {}),
  });
  if (!parsedArgs.success) {
    throw new AgentToolError(
      `Argumen evaluate_route_options tidak valid: ${formatZodIssues(parsedArgs.error.issues)}`,
    );
  }
  const costShocks = parsedArgs.data.cost_shocks;
  const routeFilter = parsedArgs.data.route_filter;

  let contexts: RouteCostContext[];
  try {
    contexts = await store.listRouteCostContexts();
  } catch (error) {
    throw new AgentInfraError(
      `Gagal membaca rute dan biaya aktif: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }

  const filtered = filterRoutes(contexts, routeFilter);
  if (filtered.length === 0) {
    throw new AgentToolError(
      routeFilter
        ? `Tidak ada rute yang cocok dengan filter "${routeFilter}".`
        : 'Data rute kosong; seed rute belum dijalankan.',
    );
  }

  const snapshots = filtered.map(toRouteCostSnapshot);
  const results = buildSimulationResults(snapshots, costShocks);
  const simulationId = (options.createSimulationId ?? makeSimulationId)();

  try {
    await store.insertSimulation({
      simulation_id: simulationId,
      run_id: runId,
      cost_shocks: costShocks,
      results,
    });
  } catch (error) {
    throw new AgentInfraError(
      `Gagal menyimpan simulations: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }

  try {
    await store.updateAgentRunSimulationId(runId, simulationId);
  } catch (error) {
    throw new AgentInfraError(
      `Simulasi ${simulationId} tersimpan tetapi gagal menautkan simulation_id ke agent_runs: ` +
        (error instanceof Error ? error.message : String(error)),
      { cause: error },
    );
  }

  return {
    simulationId,
    costShocks,
    ...(routeFilter !== undefined ? { routeFilter } : {}),
    evaluations: results.routes.map((route) => route.evaluation),
    results,
  };
}
