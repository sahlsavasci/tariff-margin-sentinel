/**
 * POST /api/agent/fallback — mode fallback deterministik preset baseline
 * (PRD 4.2, AC-09). Memakai fungsi evaluasi + pembuat staging bersama
 * (`lib/agent/evaluate.ts`, `lib/agent/staging.ts`) lewat executor yang sama,
 * bukan salinan logika. Tidak memanggil Gemini.
 */

import { makeBatchId, PRESET_INSTRUCTIONS } from '@/lib/agent/batch';
import { buildExecutiveSummaryTemplate } from '@/lib/agent/loop';
import { createSupabaseAgentStore } from '@/lib/agent/supabase-store';
import { createToolExecutor } from '@/lib/agent/tool-executor';
import {
  appendAgentRunTrace,
  createAgentRun,
  finishAgentRun,
  getActiveRunLock,
  supabaseAdmin,
  type AgentRunRow,
} from '@/lib/db/server';
import { getIpHash } from '@/lib/rate-limit';
import type { CostShockInput, OptionCode, SseEvent } from '@/lib/schemas';

export const BASELINE_SHOCKS: CostShockInput = {
  fuel_pct: 20,
  toll_pct: 15,
  driver_maintenance_pct: 0,
  other_pct: 0,
};

const FALLBACK_AGENT_NOTE =
  'Pilihan ini mengikuti kebijakan default untuk rute yang dievaluasi tanpa bantuan agen AI.';
const FALLBACK_SUMMARY_NOTE =
  'Mode fallback deterministik dipakai karena agen AI tidak tersedia; seluruh usulan memakai kebijakan default.';
const FALLBACK_PLAN_TEXT =
  'Menjalankan kebijakan default deterministik untuk preset baseline tanpa agen AI.';

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function readFallbackBody(request: Request): Promise<{ ok: true } | { ok: false; response: Response }> {
  const raw = await request.text();
  if (!raw.trim()) return { ok: true };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      response: jsonResponse(
        { error_code: 'VALIDATION_ERROR', message: 'Body harus berupa JSON yang valid.' },
        400,
      ),
    };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      ok: false,
      response: jsonResponse(
        { error_code: 'VALIDATION_ERROR', message: 'Body harus berupa objek JSON.' },
        400,
      ),
    };
  }
  const record = parsed as Record<string, unknown>;
  const preset = record.preset;
  if (preset !== undefined && preset !== 1) {
    return {
      ok: false,
      response: jsonResponse(
        { error_code: 'VALIDATION_ERROR', message: 'Fallback hanya mendukung preset baseline (1).' },
        400,
      ),
    };
  }
  return { ok: true };
}

interface EvaluationToolData {
  simulation_id: string;
  routes?: Array<{ route_id: string; default_option: OptionCode }>;
}

export async function POST(request: Request): Promise<Response> {
  const body = await readFallbackBody(request);
  if (!body.ok) return body.response;

  let run: AgentRunRow;
  const ipHash = getIpHash(request);
  try {
    const active = await getActiveRunLock();
    if (active) {
      return jsonResponse({ error_code: 'SIMULATION_IN_PROGRESS' }, 409);
    }
    run = await createAgentRun({
      batchId: makeBatchId(),
      managerInstruction: PRESET_INSTRUCTIONS[1],
      agentMode: 'FALLBACK',
      modelName: 'deterministic-fallback',
      ipHash,
    });
  } catch (error) {
    console.error(
      '[agent/fallback] gagal menyiapkan run:',
      error instanceof Error ? error.message : error,
    );
    return jsonResponse({ error_code: 'AGENT_UNAVAILABLE' }, 502);
  }

  const startedAt = Date.now();
  const trace = async (event: SseEvent) => {
    try {
      await appendAgentRunTrace(run.run_id, event);
    } catch (error) {
      console.error(
        '[agent/fallback] gagal menulis trace:',
        error instanceof Error ? error.message : error,
      );
    }
  };

  try {
    const store = createSupabaseAgentStore(supabaseAdmin);
    const executor = createToolExecutor({
      store,
      runId: run.run_id,
      batchId: run.batch_id,
    });

    await trace({ event: 'run_started', run_id: run.run_id, batch_id: run.batch_id });
    await trace({ event: 'plan', text: FALLBACK_PLAN_TEXT });

    await trace({
      event: 'tool_call',
      step: 1,
      tool_name: 'get_route_cost_data',
      args: {},
    });
    const routeData = await executor.getRouteCostData({});
    await trace({
      event: 'tool_result',
      step: 1,
      tool_name: 'get_route_cost_data',
      summary: routeData.summary,
    });

    await trace({
      event: 'tool_call',
      step: 2,
      tool_name: 'evaluate_route_options',
      args: { cost_shocks: BASELINE_SHOCKS },
    });
    const evaluated = await executor.evaluateRouteOptions({ cost_shocks: BASELINE_SHOCKS });
    await trace({
      event: 'tool_result',
      step: 2,
      tool_name: 'evaluate_route_options',
      summary: evaluated.summary,
    });

    const evaluationData = evaluated.data as EvaluationToolData;
    const routes = evaluationData.routes ?? [];
    if (routes.length === 0) {
      throw new Error('Evaluasi fallback tidak menghasilkan rute.');
    }
    const selections = routes.map((route) => ({
      route_id: route.route_id,
      selected_option: route.default_option,
      agent_note: FALLBACK_AGENT_NOTE,
    }));
    const stagingArgs = {
      simulation_id: evaluated.simulationId,
      selections,
      summary_note: FALLBACK_SUMMARY_NOTE,
    };

    await trace({
      event: 'tool_call',
      step: 3,
      tool_name: 'create_staging_rate_proposal',
      args: stagingArgs,
    });
    const staged = await executor.createStagingRateProposal(stagingArgs, {
      agentNoteRejected: {},
      summaryNoteRejected: false,
    });
    await trace({
      event: 'tool_result',
      step: 3,
      tool_name: 'create_staging_rate_proposal',
      summary: staged.summary,
    });
    await trace({
      event: 'staging_created',
      simulation_id: staged.simulationId,
      low_risk_count: staged.lowRiskCount,
      high_risk_count: staged.highRiskCount,
    });

    const executiveSummary =
      `${buildExecutiveSummaryTemplate(
        staged.lowRiskCount,
        staged.highRiskCount,
        routes.map((route) => route.route_id),
      )} ${FALLBACK_SUMMARY_NOTE}`;
    await trace({ event: 'summary', executive_summary: executiveSummary });
    const durationMs = Math.max(0, Date.now() - startedAt);
    await trace({ event: 'run_completed', run_id: run.run_id, duration_ms: durationMs });

    try {
      await finishAgentRun(run.run_id, {
        status: 'COMPLETED',
        errorCode: null,
        durationMs,
        executiveSummary,
        parsedCostShocks: BASELINE_SHOCKS,
        routeFilter: null,
        simulationId: staged.simulationId,
        toolCallsCount: 3,
      });
    } catch (error) {
      console.error(
        '[agent/fallback] gagal finalisasi run:',
        error instanceof Error ? error.message : error,
      );
    }

    return jsonResponse(
      {
        run_id: run.run_id,
        batch_id: run.batch_id,
        simulation_id: staged.simulationId,
        status: 'COMPLETED',
        agent_mode: 'FALLBACK',
        low_risk_count: staged.lowRiskCount,
        high_risk_count: staged.highRiskCount,
        staging_count: routes.length,
        executive_summary: executiveSummary,
      },
      200,
    );
  } catch (error) {
    console.error(
      '[agent/fallback] gagal:',
      error instanceof Error ? error.message : error,
    );
    const durationMs = Math.max(0, Date.now() - startedAt);
    try {
      await trace({
        event: 'run_failed',
        run_id: run.run_id,
        error_code: 'AGENT_UNAVAILABLE',
        message: 'Mode fallback gagal diselesaikan. Silakan coba lagi.',
      });
      await finishAgentRun(run.run_id, {
        status: 'FAILED',
        errorCode: 'AGENT_UNAVAILABLE',
        durationMs,
        toolCallsCount: 0,
      });
    } catch (writeError) {
      console.error(
        '[agent/fallback] gagal mencatat status FAILED:',
        writeError instanceof Error ? writeError.message : writeError,
      );
    }
    return jsonResponse({ error_code: 'AGENT_UNAVAILABLE' }, 502);
  }
}
