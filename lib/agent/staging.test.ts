import { describe, expect, it } from 'vitest';

import type { CreateStagingRateProposalArgs } from '../schemas';

import {
  BASELINE_SHOCKS,
  DEFAULT_SELECTIONS,
  FakeAgentStore,
  VALID_SUMMARY_NOTE,
  baselineResults,
} from './cp2-test-fixtures';
import { AgentInfraError, AgentToolError, SimulationFormatError } from './errors';
import {
  assertSelectionCoverage,
  buildStagingRows,
  createStagingProposal,
} from './staging';
import { NEUTRAL_AGENT_NOTE } from './validate-note';

const results = baselineResults();

const baseArgs: CreateStagingRateProposalArgs = {
  simulation_id: 'sim-1',
  selections: DEFAULT_SELECTIONS,
  summary_note: VALID_SUMMARY_NOTE,
};

const context = { agentNoteRejected: {}, summaryNoteRejected: false };

async function setupStore(): Promise<FakeAgentStore> {
  const store = new FakeAgentStore();
  await store.insertSimulation({
    simulation_id: 'sim-1',
    run_id: 'run-1',
    cost_shocks: BASELINE_SHOCKS,
    results,
  });
  store.calls = [];
  return store;
}

describe('buildStagingRows — pilihan default (fallback)', () => {
  const rows = buildStagingRows({
    batchId: 'BATCH-1',
    simulationId: 'sim-1',
    costShocks: BASELINE_SHOCKS,
    results,
    args: baseArgs,
    context,
  });

  it('menghasilkan 6 baris PENDING_APPROVAL dengan 3 LOW / 3 HIGH', () => {
    expect(rows).toHaveLength(6);
    expect(rows.every((row) => row.status === 'PENDING_APPROVAL')).toBe(true);
    expect(rows.filter((row) => row.risk_level === 'LOW_RISK').map((r) => r.route_id)).toEqual([
      'RT-04',
      'RT-05',
      'RT-06',
    ]);
    expect(rows.filter((row) => row.risk_level === 'HIGH_RISK')).toHaveLength(3);
    expect(rows.every((row) => row.is_agent_override === false)).toBe(true);
    expect(rows.every((row) => !row.risk_reasons.includes('AGENT_OVERRIDE_DEFAULT'))).toBe(true);
  });

  it('RT-01 memetakan seluruh angka dari simulations ke kolom rate_staging', () => {
    const rt01 = rows.find((row) => row.route_id === 'RT-01');
    if (!rt01) throw new Error('RT-01 tidak ada');
    expect(rt01.batch_id).toBe('BATCH-1');
    expect(rt01.simulation_id).toBe('sim-1');
    expect(rt01.cost_shocks).toEqual(BASELINE_SHOCKS);
    expect(rt01.default_option).toBe('CONTRACT_CAPPED');
    expect(rt01.selected_option).toBe('CONTRACT_CAPPED');
    expect(rt01.old_rate).toBe(4500000);
    expect(rt01.projected_cost_per_trip).toBe(3617500);
    expect(rt01.proposed_rate).toBe(4725000);
    expect(rt01.stressed_margin_bp).toBe(1961);
    expect(rt01.proposed_margin_bp).toBe(2344);
    expect(rt01.rate_change_bp).toBe(500);
    expect(rt01.baseline_monthly_trips).toBe(40);
    expect(rt01.projected_monthly_trips).toBe(38.4);
    expect(rt01.baseline_monthly_gross_profit).toBe(50000000);
    expect(rt01.stressed_monthly_gross_profit).toBe(35300000);
    expect(rt01.projected_monthly_gross_profit).toBe(42528000);
    expect(rt01.risk_level).toBe('HIGH_RISK');
    expect(rt01.risk_reasons).toEqual(['BELOW_MIN_MARGIN_TARGET']);
    expect(rt01.evaluated_options).toHaveLength(3);
    expect(rt01.rationale_template).toContain('Rekomendasi CONTRACT_CAPPED: tarif Rp4.725.000');
    expect(rt01.agent_note_rejected).toBe(false);
  });
});

describe('buildStagingRows — override agen', () => {
  it('RT-05 HOLD_CURRENT menambah AGENT_OVERRIDE_DEFAULT dan HIGH_RISK', () => {
    const args: CreateStagingRateProposalArgs = {
      ...baseArgs,
      selections: DEFAULT_SELECTIONS.map((selection) =>
        selection.route_id === 'RT-05'
          ? { ...selection, selected_option: 'HOLD_CURRENT' as const }
          : selection,
      ),
    };
    const rows = buildStagingRows({
      batchId: 'BATCH-1',
      simulationId: 'sim-1',
      costShocks: BASELINE_SHOCKS,
      results,
      args,
      context,
    });
    const rt05 = rows.find((row) => row.route_id === 'RT-05');
    if (!rt05) throw new Error('RT-05 tidak ada');
    expect(rt05.is_agent_override).toBe(true);
    expect(rt05.risk_level).toBe('HIGH_RISK');
    expect(rt05.risk_reasons).toEqual(['BELOW_MIN_MARGIN_TARGET', 'AGENT_OVERRIDE_DEFAULT']);
    expect(rt05.rationale_template).toBe(
      'Agen memilih HOLD_CURRENT menggantikan default FULL_RECOVERY. Tarif tetap Rp1.500.000. ' +
        'Margin 18,87% (target 20,00%). Laba kotor Rp28.300.000/bulan, dibanding Rp29.873.733/bulan pada FULL_RECOVERY (selisih Rp1.573.733/bulan).',
    );
  });
});

describe('buildStagingRows — validasi seleksi dan catatan', () => {
  it('menolak seleksi kurang, lebih, dan duplikat', () => {
    expect(() =>
      assertSelectionCoverage(results, DEFAULT_SELECTIONS.slice(0, 5)),
    ).toThrow(/belum dipilih: RT-06/);
    expect(() =>
      assertSelectionCoverage(results, [
        ...DEFAULT_SELECTIONS,
        {
          route_id: 'RT-99',
          selected_option: 'FULL_RECOVERY',
          agent_note: 'Catatan untuk rute yang tidak ada pada simulasi ini.',
        },
      ]),
    ).toThrow(/tidak ada di simulasi: RT-99/);
    expect(() =>
      assertSelectionCoverage(results, [...DEFAULT_SELECTIONS, DEFAULT_SELECTIONS[0]]),
    ).toThrow(/satu kali/);
  });

  it('agent_note tidak valid tanpa flag rejected → AgentToolError', () => {
    const args: CreateStagingRateProposalArgs = {
      ...baseArgs,
      selections: DEFAULT_SELECTIONS.map((selection, index) =>
        index === 0 ? { ...selection, agent_note: 'Naikkan tarif sebesar 5% untuk rute ini.' } : selection,
      ),
    };
    expect(() =>
      buildStagingRows({
        batchId: 'BATCH-1',
        simulationId: 'sim-1',
        costShocks: BASELINE_SHOCKS,
        results,
        args,
        context,
      }),
    ).toThrow(AgentToolError);
  });

  it('agent_note ditolak dua kali → kalimat netral + agent_note_rejected true', () => {
    const args: CreateStagingRateProposalArgs = {
      ...baseArgs,
      selections: DEFAULT_SELECTIONS.map((selection, index) =>
        index === 0 ? { ...selection, agent_note: 'Naikkan tarif sebesar 5% untuk rute ini.' } : selection,
      ),
    };
    const rows = buildStagingRows({
      batchId: 'BATCH-1',
      simulationId: 'sim-1',
      costShocks: BASELINE_SHOCKS,
      results,
      args,
      context: { agentNoteRejected: { 'RT-01': true }, summaryNoteRejected: false },
    });
    const rt01 = rows.find((row) => row.route_id === 'RT-01');
    expect(rt01?.agent_note).toBe(NEUTRAL_AGENT_NOTE);
    expect(rt01?.agent_note_rejected).toBe(true);
  });

  it('summary_note tidak valid ditolak kecuali sudah ditandai rejected oleh loop', () => {
    const invalidSummary: CreateStagingRateProposalArgs = {
      ...baseArgs,
      summary_note: 'Ringkasan: naikkan tarif lima persen untuk semua rute.',
    };
    expect(() =>
      buildStagingRows({
        batchId: 'BATCH-1',
        simulationId: 'sim-1',
        costShocks: BASELINE_SHOCKS,
        results,
        args: invalidSummary,
        context,
      }),
    ).toThrow(AgentToolError);

    const rows = buildStagingRows({
      batchId: 'BATCH-1',
      simulationId: 'sim-1',
      costShocks: BASELINE_SHOCKS,
      results,
      args: invalidSummary,
      context: { agentNoteRejected: {}, summaryNoteRejected: true },
    });
    expect(rows).toHaveLength(6);
  });
});

describe('createStagingProposal — orkestrasi DB', () => {
  it('insert baris baru lalu supersede batch lama yang spesifik', async () => {
    const store = await setupStore();
    store.runs.set('run-0', { run_id: 'run-0', batch_id: 'BATCH-0' });

    // Batch lama pending + batch lama yang sudah APPROVED (tidak boleh disentuh).
    store.staging.push(
      {
        batch_id: 'BATCH-0',
        simulation_id: 'sim-0',
        route_id: 'RT-01',
        cost_shocks: BASELINE_SHOCKS,
        default_option: 'CONTRACT_CAPPED',
        selected_option: 'CONTRACT_CAPPED',
        is_agent_override: false,
        evaluated_options: [],
        old_rate: 4500000,
        projected_cost_per_trip: 3617500,
        proposed_rate: 4725000,
        stressed_margin_bp: 1961,
        proposed_margin_bp: 2344,
        rate_change_bp: 500,
        baseline_monthly_trips: 40,
        projected_monthly_trips: 38.4,
        baseline_monthly_gross_profit: 50000000,
        stressed_monthly_gross_profit: 35300000,
        projected_monthly_gross_profit: 42528000,
        risk_level: 'HIGH_RISK',
        risk_reasons: ['BELOW_MIN_MARGIN_TARGET'],
        rationale_template: 'lama',
        agent_note: 'Catatan staging lama yang akan digantikan batch baru.',
        agent_note_rejected: false,
        status: 'PENDING_APPROVAL',
      },
      {
        batch_id: 'BATCH-OLDEST',
        simulation_id: 'sim-oldest',
        route_id: 'RT-02',
        cost_shocks: BASELINE_SHOCKS,
        default_option: 'CONTRACT_CAPPED',
        selected_option: 'CONTRACT_CAPPED',
        is_agent_override: false,
        evaluated_options: [],
        old_rate: 2800000,
        projected_cost_per_trip: 2263000,
        proposed_rate: 2940000,
        stressed_margin_bp: 1918,
        proposed_margin_bp: 2303,
        rate_change_bp: 500,
        baseline_monthly_trips: 60,
        projected_monthly_trips: 56.7,
        baseline_monthly_gross_profit: 45000000,
        stressed_monthly_gross_profit: 32220000,
        projected_monthly_gross_profit: 38385900,
        risk_level: 'HIGH_RISK',
        risk_reasons: ['BELOW_MIN_MARGIN_TARGET'],
        rationale_template: 'lama',
        agent_note: 'Catatan staging yang sudah diputuskan sebelumnya.',
        agent_note_rejected: false,
        status: 'APPROVED',
      },
    );

    const result = await createStagingProposal({
      store,
      runId: 'run-1',
      batchId: 'BATCH-1',
      args: baseArgs,
      context,
    });

    expect(result.stagingCount).toBe(6);
    expect(result.lowRiskCount).toBe(3);
    expect(result.highRiskCount).toBe(3);
    expect(result.idempotent).toBe(false);
    expect(store.staging.filter((row) => row.batch_id === 'BATCH-0')[0].status).toBe('SUPERSEDED');
    expect(store.staging.filter((row) => row.batch_id === 'BATCH-OLDEST')[0].status).toBe('APPROVED');
    expect(store.staging.filter((row) => row.batch_id === 'BATCH-1')).toHaveLength(6);

    const insertIndex = store.calls.indexOf('insertStaging:6');
    const supersedeIndex = store.calls.indexOf('supersede:BATCH-0');
    expect(insertIndex).toBeGreaterThanOrEqual(0);
    expect(supersedeIndex).toBeGreaterThan(insertIndex);
    expect(store.calls.some((call) => call.includes('BATCH-OLDEST'))).toBe(false);
  });

  it('idempoten saat retry: tidak insert ulang dan tetap supersede batch lama', async () => {
    const store = await setupStore();
    const first = await createStagingProposal({
      store,
      runId: 'run-1',
      batchId: 'BATCH-1',
      args: baseArgs,
      context,
    });
    expect(first.idempotent).toBe(false);

    store.staging.push({
      batch_id: 'BATCH-X',
      simulation_id: 'sim-x',
      route_id: 'RT-01',
      cost_shocks: BASELINE_SHOCKS,
      default_option: 'FULL_RECOVERY',
      selected_option: 'FULL_RECOVERY',
      is_agent_override: false,
      evaluated_options: [],
      old_rate: 4500000,
      projected_cost_per_trip: 3000000,
      proposed_rate: 4824000,
      stressed_margin_bp: 1961,
      proposed_margin_bp: 2501,
      rate_change_bp: 720,
      baseline_monthly_trips: 40,
      projected_monthly_trips: 24.1,
      baseline_monthly_gross_profit: 50000000,
      stressed_monthly_gross_profit: 35300000,
      projected_monthly_gross_profit: 29107343,
      risk_level: 'HIGH_RISK',
      risk_reasons: ['BELOW_MIN_MARGIN_TARGET'],
      rationale_template: 'x',
      agent_note: 'Catatan staging untuk batch lain yang masih menunggu.',
      agent_note_rejected: false,
      status: 'PENDING_APPROVAL',
    });

    const second = await createStagingProposal({
      store,
      runId: 'run-1',
      batchId: 'BATCH-1',
      args: baseArgs,
      context,
    });
    expect(second.idempotent).toBe(true);
    expect(second.stagingCount).toBe(6);
    expect(store.calls.filter((call) => call.startsWith('insertStaging:'))).toHaveLength(1);
    expect(store.staging.filter((row) => row.batch_id === 'BATCH-1')).toHaveLength(6);
    expect(store.staging.find((row) => row.batch_id === 'BATCH-X')?.status).toBe('SUPERSEDED');
  });

  it('retry idempoten tetap menolak seleksi tidak lengkap tanpa insert', async () => {
    const store = await setupStore();
    await createStagingProposal({
      store,
      runId: 'run-1',
      batchId: 'BATCH-1',
      args: baseArgs,
      context,
    });
    const insertsBefore = store.calls.filter((call) => call.startsWith('insertStaging:')).length;

    await expect(
      createStagingProposal({
        store,
        runId: 'run-1',
        batchId: 'BATCH-1',
        args: { ...baseArgs, selections: baseArgs.selections.slice(0, -1) },
        context,
      }),
    ).rejects.toBeInstanceOf(AgentToolError);

    const insertsAfter = store.calls.filter((call) => call.startsWith('insertStaging:')).length;
    expect(insertsAfter).toBe(insertsBefore);
    expect(store.staging).toHaveLength(6);
  });

  it('retry idempoten menolak agent_note tidak valid tanpa flag rejected', async () => {
    const store = await setupStore();
    await createStagingProposal({
      store,
      runId: 'run-1',
      batchId: 'BATCH-1',
      args: baseArgs,
      context,
    });
    await expect(
      createStagingProposal({
        store,
        runId: 'run-1',
        batchId: 'BATCH-1',
        args: {
          ...baseArgs,
          selections: baseArgs.selections.map((selection, index) =>
            index === 0
              ? { ...selection, agent_note: 'Naikkan tarif sebesar 5% untuk rute ini.' }
              : selection,
          ),
        },
        context,
      }),
    ).rejects.toBeInstanceOf(AgentToolError);
    expect(store.staging).toHaveLength(6);
  });

  it('menolak simulation_id milik run lain tanpa insert', async () => {
    const store = await setupStore();
    store.runs.set('run-2', { run_id: 'run-2', batch_id: 'BATCH-2' });
    await expect(
      createStagingProposal({
        store,
        runId: 'run-2',
        batchId: 'BATCH-2',
        args: baseArgs,
        context,
      }),
    ).rejects.toBeInstanceOf(AgentToolError);
    expect(store.calls.filter((call) => call.startsWith('insertStaging:'))).toHaveLength(0);
  });

  it('menolak simulation_id yang tidak ada', async () => {
    const store = await setupStore();
    await expect(
      createStagingProposal({
        store,
        runId: 'run-1',
        batchId: 'BATCH-1',
        args: { ...baseArgs, simulation_id: 'sim-tidak-ada' },
        context,
      }),
    ).rejects.toBeInstanceOf(AgentToolError);
  });

  it('menolak args tidak valid (seleksi duplikat/terlalu pendek) → AgentToolError', async () => {
    const store = await setupStore();
    await expect(
      createStagingProposal({
        store,
        runId: 'run-1',
        batchId: 'BATCH-1',
        args: {
          ...baseArgs,
          selections: [...DEFAULT_SELECTIONS, DEFAULT_SELECTIONS[0]],
        },
        context,
      }),
    ).rejects.toBeInstanceOf(AgentToolError);
    await expect(
      createStagingProposal({
        store,
        runId: 'run-1',
        batchId: 'BATCH-1',
        args: { ...baseArgs, summary_note: 'pendek' },
        context,
      }),
    ).rejects.toBeInstanceOf(AgentToolError);
  });

  it('results legacy → SimulationFormatError dengan pesan jelas', async () => {
    const store = await setupStore();
    store.simulationOverride = {
      simulation_id: 'sim-1',
      run_id: 'run-1',
      cost_shocks: BASELINE_SHOCKS,
      results: { routes: [] },
    };
    await expect(
      createStagingProposal({
        store,
        runId: 'run-1',
        batchId: 'BATCH-1',
        args: baseArgs,
        context,
      }),
    ).rejects.toBeInstanceOf(SimulationFormatError);
  });

  it('gagal insert staging → AgentInfraError; batch lama tidak tersupersede', async () => {
    const store = await setupStore();
    store.staging.push({
      batch_id: 'BATCH-0',
      simulation_id: 'sim-0',
      route_id: 'RT-01',
      cost_shocks: BASELINE_SHOCKS,
      default_option: 'CONTRACT_CAPPED',
      selected_option: 'CONTRACT_CAPPED',
      is_agent_override: false,
      evaluated_options: [],
      old_rate: 4500000,
      projected_cost_per_trip: 3617500,
      proposed_rate: 4725000,
      stressed_margin_bp: 1961,
      proposed_margin_bp: 2344,
      rate_change_bp: 500,
      baseline_monthly_trips: 40,
      projected_monthly_trips: 38.4,
      baseline_monthly_gross_profit: 50000000,
      stressed_monthly_gross_profit: 35300000,
      projected_monthly_gross_profit: 42528000,
      risk_level: 'HIGH_RISK',
      risk_reasons: ['BELOW_MIN_MARGIN_TARGET'],
      rationale_template: 'lama',
      agent_note: 'Catatan staging lama yang harus tetap pending saat insert gagal.',
      agent_note_rejected: false,
      status: 'PENDING_APPROVAL',
    });
    store.failInsertStaging = true;

    await expect(
      createStagingProposal({
        store,
        runId: 'run-1',
        batchId: 'BATCH-1',
        args: baseArgs,
        context,
      }),
    ).rejects.toBeInstanceOf(AgentInfraError);
    expect(store.staging.find((row) => row.batch_id === 'BATCH-0')?.status).toBe('PENDING_APPROVAL');
    expect(store.calls.some((call) => call.startsWith('supersede:'))).toBe(false);
  });

  it('batch_id tidak cocok dengan agent_runs → AgentInfraError', async () => {
    const store = await setupStore();
    await expect(
      createStagingProposal({
        store,
        runId: 'run-1',
        batchId: 'BATCH-SALAH',
        args: baseArgs,
        context,
      }),
    ).rejects.toBeInstanceOf(AgentInfraError);
  });
});
