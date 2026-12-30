import { describe, expect, it } from 'vitest';

import {
  BASELINE_SHOCKS,
  DEFAULT_SELECTIONS,
  FakeAgentStore,
  VALID_SUMMARY_NOTE,
} from './cp2-test-fixtures';
import { AgentToolError } from './errors';
import { createToolExecutor } from './tool-executor';

function setup() {
  const store = new FakeAgentStore();
  const executor = createToolExecutor({ store, runId: 'run-1', batchId: 'BATCH-1' });
  return { store, executor };
}

describe('createToolExecutor — getRouteCostData', () => {
  it('mengembalikan semua rute beserta konteks klien dan biaya aktif', async () => {
    const { executor } = setup();
    const result = await executor.getRouteCostData({});
    const data = result.data as Array<Record<string, unknown>>;
    expect(data).toHaveLength(6);
    expect(data[0]).toMatchObject({
      route_id: 'RT-01',
      client_tier: 'STANDARD',
      contract_renewal_date: '2027-06-30',
    });
    expect(data[0].relationship_notes).toBeTypeOf('string');
    expect(data[0].costs).toBeTypeOf('object');
  });

  it('menerapkan route_filter', async () => {
    const { executor } = setup();
    const result = await executor.getRouteCostData({ route_filter: 'RT-05' });
    const data = result.data as Array<{ route_id: string }>;
    expect(data.map((row) => row.route_id)).toEqual(['RT-05']);
  });

  it('filter tanpa hasil → AgentToolError', async () => {
    const { executor } = setup();
    await expect(executor.getRouteCostData({ route_filter: 'tidak-ada' })).rejects.toBeInstanceOf(
      AgentToolError,
    );
  });
});

describe('createToolExecutor — evaluate + staging end-to-end (tanpa LLM)', () => {
  it('evaluate_route_options menyimpan simulasi dan mengembalikan simulation_id', async () => {
    const { store, executor } = setup();
    const result = await executor.evaluateRouteOptions({ cost_shocks: BASELINE_SHOCKS });
    expect(result.simulationId).toMatch(/^sim-/);
    expect(result.costShocks).toEqual(BASELINE_SHOCKS);
    expect(store.simulations.has(result.simulationId)).toBe(true);

    const data = result.data as { simulation_id: string; routes: Array<{ route_id: string; options: unknown[] }> };
    expect(data.simulation_id).toBe(result.simulationId);
    expect(data.routes).toHaveLength(6);
    expect(data.routes[0].options).toHaveLength(3);
  });

  it('create_staging_rate_proposal memakai simulation_id dari evaluate', async () => {
    const { store, executor } = setup();
    const evaluated = await executor.evaluateRouteOptions({ cost_shocks: BASELINE_SHOCKS });
    const result = await executor.createStagingRateProposal(
      {
        simulation_id: evaluated.simulationId,
        selections: DEFAULT_SELECTIONS,
        summary_note: VALID_SUMMARY_NOTE,
      },
      { agentNoteRejected: {}, summaryNoteRejected: false },
    );

    expect(result.simulationId).toBe(evaluated.simulationId);
    expect(result.lowRiskCount).toBe(3);
    expect(result.highRiskCount).toBe(3);
    expect(store.staging).toHaveLength(6);
    const data = result.data as { saved_count: number; per_route: Array<{ route_id: string; risk_level: string }> };
    expect(data.saved_count).toBe(6);
    expect(data.per_route.find((row) => row.route_id === 'RT-01')?.risk_level).toBe('HIGH_RISK');
  });

  it('meneruskan konteks penolakan catatan ke builder staging', async () => {
    const { store, executor } = setup();
    const evaluated = await executor.evaluateRouteOptions({ cost_shocks: BASELINE_SHOCKS });
    await executor.createStagingRateProposal(
      {
        simulation_id: evaluated.simulationId,
        selections: DEFAULT_SELECTIONS.map((selection, index) =>
          index === 0
            ? { ...selection, agent_note: 'Naikkan tarif sebesar 5% untuk rute ini.' }
            : selection,
        ),
        summary_note: VALID_SUMMARY_NOTE,
      },
      { agentNoteRejected: { 'RT-01': true }, summaryNoteRejected: false },
    );
    const rt01 = store.staging.find((row) => row.route_id === 'RT-01');
    expect(rt01?.agent_note_rejected).toBe(true);
  });
});
