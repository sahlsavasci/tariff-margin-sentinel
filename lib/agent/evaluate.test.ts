import { describe, expect, it } from 'vitest';

import { AgentInfraError, AgentToolError, SimulationFormatError } from './errors';
import {
  buildSimulationResults,
  evaluateAndSaveSimulation,
  filterRoutes,
  toRouteCostSnapshot,
} from './evaluate';
import {
  BASELINE_SHOCKS,
  FakeAgentStore,
  ROUTE_CONTEXTS,
  baselineResults,
} from './cp2-test-fixtures';
import {
  SIMULATION_SCHEMA_VERSION,
  SimulationResultsEnvelopeSchema,
  parseSimulationResults,
} from './simulation-results';

describe('filterRoutes (PRD 9.1)', () => {
  it('tanpa filter mengembalikan semua rute', () => {
    expect(filterRoutes(ROUTE_CONTEXTS)).toHaveLength(6);
  });

  it('cocok ke route_id tanpa memandang huruf besar/kecil', () => {
    expect(filterRoutes(ROUTE_CONTEXTS, 'rt-05').map((r) => r.route_id)).toEqual(['RT-05']);
  });

  it('cocok ke service_type', () => {
    expect(filterRoutes(ROUTE_CONTEXTS, 'ftl').map((r) => r.route_id)).toEqual(['RT-01', 'RT-03']);
  });

  it('cocok ke kata di route_name', () => {
    expect(filterRoutes(ROUTE_CONTEXTS, 'surabaya').map((r) => r.route_id)).toEqual([
      'RT-01',
      'RT-03',
    ]);
    expect(filterRoutes(ROUTE_CONTEXTS, 'yogyakarta').map((r) => r.route_id)).toEqual(['RT-06']);
  });

  it('tidak cocok menghasilkan array kosong', () => {
    expect(filterRoutes(ROUTE_CONTEXTS, 'tidak-ada')).toEqual([]);
  });
});

describe('buildSimulationResults — envelope simulations.results', () => {
  it('memuat schema_version dan field yang dibutuhkan staging', () => {
    const results = baselineResults();
    expect(results.schema_version).toBe(SIMULATION_SCHEMA_VERSION);
    expect(SimulationResultsEnvelopeSchema.safeParse(results).success).toBe(true);
    expect(results.routes).toHaveLength(6);

    const rt01 = results.routes.find((r) => r.evaluation.route_id === 'RT-01');
    if (!rt01) throw new Error('RT-01 tidak ada');
    expect(rt01.old_rate).toBe(4500000);
    expect(rt01.baseline_monthly_trips).toBe(40);
    expect(rt01.min_margin_bp).toBe(2500);
    expect(rt01.max_rate_increase_bp).toBe(500);
    expect(rt01.evaluation.default_option).toBe('CONTRACT_CAPPED');
    expect(rt01.evaluation.options.map((o) => o.rate)).toEqual([4824000, 4725000, 4500000]);
  });

  it('menolak daftar rute kosong', () => {
    expect(() => buildSimulationResults([], BASELINE_SHOCKS)).toThrow(AgentToolError);
  });
});

describe('parseSimulationResults — guard legacy row', () => {
  it('baris legacy tanpa schema_version memberi pesan jelas', () => {
    let caught: unknown;
    try {
      parseSimulationResults({ routes: [] });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SimulationFormatError);
    const message = (caught as Error).message;
    expect(message).toContain('schema_version');
    expect(message).toContain('ditemukan: tidak ada');
  });

  it('versi tidak dikenal menyebut versi yang ditemukan', () => {
    expect(() =>
      parseSimulationResults({ schema_version: 99, routes: [] }),
    ).toThrow(/ditemukan: 99/);
  });
});

describe('evaluateAndSaveSimulation', () => {
  it('menyimpan simulations lalu menautkan agent_runs.simulation_id', async () => {
    const store = new FakeAgentStore();
    const result = await evaluateAndSaveSimulation({
      store,
      runId: 'run-1',
      costShocks: BASELINE_SHOCKS,
      createSimulationId: () => 'sim-test-1',
    });

    expect(result.simulationId).toBe('sim-test-1');
    expect(result.evaluations).toHaveLength(6);
    expect(store.calls).toEqual(['insertSimulation', 'updateAgentRunSimulationId']);

    const saved = store.simulations.get('sim-test-1');
    expect(saved?.run_id).toBe('run-1');
    expect(saved?.cost_shocks).toEqual(BASELINE_SHOCKS);
    expect(SimulationResultsEnvelopeSchema.safeParse(saved?.results).success).toBe(true);
  });

  it('menerapkan route_filter dan menyimpan hanya rute terpilih', async () => {
    const store = new FakeAgentStore();
    const result = await evaluateAndSaveSimulation({
      store,
      runId: 'run-1',
      costShocks: BASELINE_SHOCKS,
      routeFilter: 'FTL',
      createSimulationId: () => 'sim-ftl',
    });
    expect(result.routeFilter).toBe('FTL');
    expect(result.evaluations.map((e) => e.route_id)).toEqual(['RT-01', 'RT-03']);
    expect(result.results.routes).toHaveLength(2);
  });

  it('filter tanpa hasil → AgentToolError dan tidak insert', async () => {
    const store = new FakeAgentStore();
    await expect(
      evaluateAndSaveSimulation({
        store,
        runId: 'run-1',
        costShocks: BASELINE_SHOCKS,
        routeFilter: 'tidak-ada',
      }),
    ).rejects.toBeInstanceOf(AgentToolError);
    expect(store.calls).toEqual([]);
  });

  it('argumen cost_shocks tidak valid → AgentToolError', async () => {
    const store = new FakeAgentStore();
    await expect(
      evaluateAndSaveSimulation({
        store,
        runId: 'run-1',
        costShocks: { ...BASELINE_SHOCKS, fuel_pct: 150 },
      }),
    ).rejects.toBeInstanceOf(AgentToolError);
    expect(store.calls).toEqual([]);
  });

  it('gagal insert simulations → AgentInfraError, update tidak dipanggil', async () => {
    const store = new FakeAgentStore();
    store.failInsertSimulation = true;
    const promise = evaluateAndSaveSimulation({
      store,
      runId: 'run-1',
      costShocks: BASELINE_SHOCKS,
      createSimulationId: () => 'sim-gagal',
    });
    await expect(promise).rejects.toBeInstanceOf(AgentInfraError);
    await expect(promise).rejects.not.toBeInstanceOf(AgentToolError);
    expect(store.calls).not.toContain('updateAgentRunSimulationId');
  });

  it('gagal menautkan simulation_id → AgentInfraError dengan pesan berbeda', async () => {
    const store = new FakeAgentStore();
    store.failUpdateRunSimulation = true;
    const promise = evaluateAndSaveSimulation({
      store,
      runId: 'run-1',
      costShocks: BASELINE_SHOCKS,
      createSimulationId: () => 'sim-taut-gagal',
    });
    await expect(promise).rejects.toBeInstanceOf(AgentInfraError);
    await expect(promise).rejects.toThrow(/gagal menautkan simulation_id/);
    expect(store.simulations.has('sim-taut-gagal')).toBe(true);
  });

  it('toRouteCostSnapshot memvalidasi data rute', () => {
    const snapshot = toRouteCostSnapshot(ROUTE_CONTEXTS[0]);
    expect(snapshot.route_id).toBe('RT-01');
  });
});
