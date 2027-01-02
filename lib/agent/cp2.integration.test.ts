/**
 * Uji integrasi CP-2 dengan Supabase dev/lokal yang sudah dimigrasi +
 * di-seed (supabase/migrations lalu supabase/seed.sql).
 *
 * Di-skip otomatis di CI. Jalankan manual:
 *   RUN_INTEGRATION=1 SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *     npx vitest run lib/agent/cp2.integration.test.ts
 *
 * Test membuat agent_runs/simulations/rate_staging sendiri dengan batch_id
 * unik lalu menandai baris test sebagai non-aktif di afterAll (tidak pernah
 * menyentuh audit_logs). Role aplikasi tidak punya hak DELETE ke tabel-tabel
 * tersebut sejak migrasi grant service_role (PRD 4.1); cleanup karena itu
 * memakai UPDATE yang memang diizinkan, bukan menambah grant DELETE.
 * RPC keputusan sengaja tidak diuji di sini karena mengubah routes dan
 * menulis audit_logs yang immutable (di luar scope CP-2).
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { OptionCode, RouteEvaluation } from '../schemas';

import { AgentToolError } from './errors';
import { createSupabaseAgentStore } from './supabase-store';
import { createToolExecutor } from './tool-executor';

const RUN_INTEGRATION =
  process.env.RUN_INTEGRATION === '1' &&
  Boolean(process.env.SUPABASE_URL?.trim()) &&
  Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());

const integration = RUN_INTEGRATION ? describe : describe.skip;

const GENERIC_NOTE =
  'Pilihan ini mengikuti kebijakan default untuk rute yang dievaluasi pada simulasi ini.';
const TARGET_NOTE =
  'Klien sedang dalam proses tender sehingga tarif ditahan sampai kontrak berikutnya selesai.';

interface TestRun {
  runId: string;
  batchId: string;
}

integration('CP-2 integrasi Supabase (migrasi + seed)', () => {
  // Callback describe tetap dieksekusi saat describe.skip; jangan non-null
  // assert env di sini. Test hanya berjalan bila RUN_INTEGRATION=1.
  const url = (process.env.SUPABASE_URL ?? 'http://localhost:54321').trim().replace(/\/rest\/v1\/?$/, '');
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? 'integration-test-key').trim();
  const client: SupabaseClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const store = createSupabaseAgentStore(client);
  const prefix = `it-cp2-${crypto.randomUUID().slice(0, 8)}`;
  const createdRuns: TestRun[] = [];
  let externalPending: Array<{ staging_id: string; resolved_at: string | null }> = [];

  beforeAll(async () => {
    // Simpan baris pending non-test yang mungkin ikut tersupersede oleh
    // perilaku AC-06 agar afterAll bisa mengembalikannya.
    const { data } = await client
      .from('rate_staging')
      .select('staging_id, resolved_at')
      .eq('status', 'PENDING_APPROVAL');
    externalPending = (data ?? []) as unknown as Array<{
      staging_id: string;
      resolved_at: string | null;
    }>;
  });

  async function createTestRun(suffix: string): Promise<TestRun> {
    const batchId = `${prefix}-${suffix}`;
    const { data, error } = await client
      .from('agent_runs')
      .insert({
        batch_id: batchId,
        manager_instruction: 'Uji integrasi CP-2 tanpa model.',
        agent_mode: 'FALLBACK',
        model_name: 'it-cp2',
        ip_hash: 'it-cp2',
        status: 'RUNNING',
      })
      .select('run_id, batch_id')
      .single();
    if (error || !data) throw new Error(`Gagal membuat agent_runs uji: ${error?.message}`);
    const run = { runId: String(data.run_id), batchId: String(data.batch_id) };
    createdRuns.push(run);
    return run;
  }

  afterAll(async () => {
    const batchIds = createdRuns.map((run) => run.batchId);
    const runIds = createdRuns.map((run) => run.runId);
    if (batchIds.length > 0) {
      await client
        .from('rate_staging')
        .update({ status: 'CANCELLED', resolved_at: new Date().toISOString() })
        .in('batch_id', batchIds);
    }
    if (runIds.length > 0) {
      // `simulations` tidak punya kolom status dan role aplikasi tidak boleh
      // DELETE; baris simulation test dibiarkan (tidak menjadi PENDING).
      await client
        .from('agent_runs')
        .update({
          status: 'FAILED',
          error_code: 'IT_CLEANUP',
          finished_at: new Date().toISOString(),
        })
        .in('run_id', runIds);
    }
    for (const row of externalPending) {
      await client
        .from('rate_staging')
        .update({ status: 'PENDING_APPROVAL', resolved_at: row.resolved_at })
        .eq('staging_id', row.staging_id);
    }
  });

  it('evaluate → staging baseline sesuai golden A.2/A.3, override RT-05, supersede batch lama', async () => {
    const { count: auditBefore } = await client
      .from('audit_logs')
      .select('log_id', { count: 'exact', head: true });

    const run1 = await createTestRun('a');
    const executor1 = createToolExecutor({ store, runId: run1.runId, batchId: run1.batchId });

    const routeData = await executor1.getRouteCostData({});
    const contexts = routeData.data as Array<{ route_id: string }>;
    expect(contexts.map((row) => row.route_id)).toEqual(
      expect.arrayContaining(['RT-01', 'RT-02', 'RT-03', 'RT-04', 'RT-05', 'RT-06']),
    );

    const evaluated = await executor1.evaluateRouteOptions({
      cost_shocks: { fuel_pct: 20, toll_pct: 15, driver_maintenance_pct: 0, other_pct: 0 },
    });
    expect(evaluated.simulationId).toMatch(/^sim-/);

    const { data: simRow, error: simError } = await client
      .from('simulations')
      .select('simulation_id, run_id, results')
      .eq('simulation_id', evaluated.simulationId)
      .single();
    expect(simError).toBeNull();
    expect(simRow?.run_id).toBe(run1.runId);

    const { data: runRow } = await client
      .from('agent_runs')
      .select('simulation_id')
      .eq('run_id', run1.runId)
      .single();
    expect(runRow?.simulation_id).toBe(evaluated.simulationId);

    const envelope = simRow?.results as {
      schema_version: number;
      routes: Array<{ evaluation: RouteEvaluation }>;
    };
    expect(envelope.schema_version).toBe(1);
    const rt01 = envelope.routes.find((r) => r.evaluation.route_id === 'RT-01')?.evaluation;
    expect(rt01?.default_option).toBe('CONTRACT_CAPPED');
    expect(rt01?.options.map((option) => option.rate)).toEqual([4824000, 4725000, 4500000]);

    const selections = envelope.routes.map(({ evaluation }) => {
      const isRt05 = evaluation.route_id === 'RT-05';
      const selected_option: OptionCode = isRt05 ? 'HOLD_CURRENT' : evaluation.default_option;
      return {
        route_id: evaluation.route_id,
        selected_option,
        agent_note: isRt05 ? TARGET_NOTE : GENERIC_NOTE,
      };
    });

    const staging1 = await executor1.createStagingRateProposal(
      {
        simulation_id: evaluated.simulationId,
        selections,
        summary_note:
          'Semua usulan telah disimpan untuk ditinjau manajer pada gerbang persetujuan.',
      },
      { agentNoteRejected: {}, summaryNoteRejected: false },
    );
    expect(staging1.simulationId).toBe(evaluated.simulationId);

    const { data: rows1, error: rowsError } = await client
      .from('rate_staging')
      .select('*')
      .eq('batch_id', run1.batchId)
      .order('route_id');
    expect(rowsError).toBeNull();
    expect(rows1).toHaveLength(envelope.routes.length);
    expect(rows1?.every((row) => row.status === 'PENDING_APPROVAL')).toBe(true);

    const stagingRt01 = rows1?.find((row) => row.route_id === 'RT-01');
    expect(stagingRt01?.proposed_rate).toBe(4725000);
    expect(stagingRt01?.risk_level).toBe('HIGH_RISK');
    expect(stagingRt01?.risk_reasons).toEqual(['BELOW_MIN_MARGIN_TARGET']);
    expect(stagingRt01?.projected_monthly_trips).toBeCloseTo(38.4, 4);
    expect(stagingRt01?.rationale_template).toContain('Rekomendasi CONTRACT_CAPPED');

    const stagingRt05 = rows1?.find((row) => row.route_id === 'RT-05');
    expect(stagingRt05?.selected_option).toBe('HOLD_CURRENT');
    expect(stagingRt05?.is_agent_override).toBe(true);
    expect(stagingRt05?.risk_level).toBe('HIGH_RISK');
    expect(stagingRt05?.risk_reasons).toEqual([
      'BELOW_MIN_MARGIN_TARGET',
      'AGENT_OVERRIDE_DEFAULT',
    ]);

    // Idempoten: panggilan kedua tidak menambah baris.
    const retry = await executor1.createStagingRateProposal(
      {
        simulation_id: evaluated.simulationId,
        selections,
        summary_note:
          'Semua usulan telah disimpan untuk ditinjau manajer pada gerbang persetujuan.',
      },
      { agentNoteRejected: {}, summaryNoteRejected: false },
    );
    expect(retry.lowRiskCount + retry.highRiskCount).toBe(rows1!.length);
    const { count: countAfterRetry } = await client
      .from('rate_staging')
      .select('staging_id', { count: 'exact', head: true })
      .eq('batch_id', run1.batchId);
    expect(countAfterRetry).toBe(rows1!.length);

    // Seleksi tidak lengkap ditolak dan tidak menambah staging.
    await expect(
      executor1.createStagingRateProposal(
        {
          simulation_id: evaluated.simulationId,
          selections: selections.slice(0, -1),
          summary_note:
            'Semua usulan telah disimpan untuk ditinjau manajer pada gerbang persetujuan.',
        },
        { agentNoteRejected: {}, summaryNoteRejected: false },
      ),
    ).rejects.toBeInstanceOf(AgentToolError);

    // simulation_id milik run lain ditolak.
    const run2 = await createTestRun('b');
    const executor2 = createToolExecutor({ store, runId: run2.runId, batchId: run2.batchId });
    await expect(
      executor2.createStagingRateProposal(
        {
          simulation_id: evaluated.simulationId,
          selections,
          summary_note:
            'Semua usulan telah disimpan untuk ditinjau manajer pada gerbang persetujuan.',
        },
        { agentNoteRejected: {}, summaryNoteRejected: false },
      ),
    ).rejects.toBeInstanceOf(AgentToolError);

    // Batch kedua menggantikan batch pertama (AC-06).
    const evaluated2 = await executor2.evaluateRouteOptions({
      cost_shocks: { fuel_pct: 20, toll_pct: 15, driver_maintenance_pct: 0, other_pct: 0 },
    });
    const { data: simRow2 } = await client
      .from('simulations')
      .select('results')
      .eq('simulation_id', evaluated2.simulationId)
      .single();
    const envelope2 = simRow2?.results as {
      routes: Array<{ evaluation: RouteEvaluation }>;
    };
    const selections2 = envelope2.routes.map(({ evaluation }) => ({
      route_id: evaluation.route_id,
      selected_option: evaluation.default_option,
      agent_note: GENERIC_NOTE,
    }));
    await executor2.createStagingRateProposal(
      {
        simulation_id: evaluated2.simulationId,
        selections: selections2,
        summary_note:
          'Semua usulan telah disimpan untuk ditinjau manajer pada gerbang persetujuan.',
      },
      { agentNoteRejected: {}, summaryNoteRejected: false },
    );

    const { data: rowsAfter2 } = await client
      .from('rate_staging')
      .select('batch_id, status')
      .in('batch_id', [run1.batchId, run2.batchId]);
    const oldRows = rowsAfter2?.filter((row) => row.batch_id === run1.batchId) ?? [];
    const newRows = rowsAfter2?.filter((row) => row.batch_id === run2.batchId) ?? [];
    expect(oldRows.length).toBeGreaterThan(0);
    expect(oldRows.every((row) => row.status === 'SUPERSEDED')).toBe(true);
    expect(newRows.length).toBeGreaterThan(0);
    expect(newRows.every((row) => row.status === 'PENDING_APPROVAL')).toBe(true);

    // CP-2 tidak menyentuh audit_logs.
    const { count: auditAfter } = await client
      .from('audit_logs')
      .select('log_id', { count: 'exact', head: true });
    expect(auditAfter).toBe(auditBefore ?? 0);
  }, 60_000);
});
