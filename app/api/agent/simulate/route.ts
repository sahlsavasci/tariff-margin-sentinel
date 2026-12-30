/**
 * POST /api/agent/simulate — loop Gemini + SSE (PRD 9.3, 9.5, AC-14).
 *
 * - Event pertama `run_started`; setiap event ditulis ke `agent_runs.trace`
 *   saat terjadi (bukan hanya di akhir).
 * - Loop dan penulisan trace TIDAK bergantung pada `request.signal` atau
 *   penutupan stream. `request.signal` hanya menandai klien putus agar
 *   enqueue SSE berhenti; `after()` menahan invocation sampai run selesai.
 * - Rate limit dan lock simulasi memakai database (bukan memori).
 */

import { after } from 'next/server';

import { makeBatchId, PRESET_INSTRUCTIONS } from '@/lib/agent/batch';
import { runAgentLoop } from '@/lib/agent/loop';
import { createLlmClientFromEnv } from '@/lib/agent/llm';
import { createSupabaseAgentStore } from '@/lib/agent/supabase-store';
import { createToolExecutor } from '@/lib/agent/tool-executor';
import {
  appendAgentRunTrace,
  createAgentRun,
  finishAgentRun,
  getActiveRunLock,
  supabaseAdmin,
  type AgentRunRow,
  type AgentTraceEntry,
} from '@/lib/db/server';
import { checkRateLimits, RATE_LIMITS, getIpHash } from '@/lib/rate-limit';
import { SimulateBodySchema, type SseEvent } from '@/lib/schemas';

// catatan: `export const runtime = 'nodejs'` tidak boleh dipakai bersama
// nextConfig.cacheComponents di Next 16; runtime default route handler adalah Node.js.
export const maxDuration = 60;

const SSE_HEADERS = {
  'Content-Type': 'text/event-stream',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no',
} as const;

export { makeBatchId, PRESET_INSTRUCTIONS };

function jsonResponse(body: unknown, status: number, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function validationError(message: string): Response {
  return jsonResponse({ error_code: 'VALIDATION_ERROR', message }, 400);
}

async function readInstruction(request: Request): Promise<{ instruction: string } | { response: Response }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return { response: validationError('Body harus berupa JSON yang valid.') };
  }
  const parsed = SimulateBodySchema.safeParse(raw);
  if (!parsed.success) {
    return {
      response: validationError(
        parsed.error.issues.map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`).join('; '),
      ),
    };
  }
  if (parsed.data.manager_instruction !== undefined) {
    return { instruction: parsed.data.manager_instruction };
  }
  const preset = parsed.data.preset as 1 | 2 | 3;
  return { instruction: PRESET_INSTRUCTIONS[preset] };
}

function emitSse(
  event: SseEvent,
  enqueue: (chunk: Uint8Array) => void,
): void {
  enqueue(
    new TextEncoder().encode(`event: ${event.event}\ndata: ${JSON.stringify(event)}\n\n`),
  );
}

export async function POST(request: Request): Promise<Response> {
  const parsedBody = await readInstruction(request);
  if ('response' in parsedBody) return parsedBody.response;
  const { instruction } = parsedBody;

  const ipHash = getIpHash(request);

  try {
    const outcome = await checkRateLimits({
      ipHash,
      endpoint: 'simulate',
      rules: RATE_LIMITS.simulate,
    });
    if (!outcome.allowed) {
      return jsonResponse(
        { error_code: 'RATE_LIMITED', retry_after_seconds: outcome.retryAfterSeconds },
        429,
        { 'Retry-After': String(outcome.retryAfterSeconds) },
      );
    }
  } catch (error) {
    console.error(
      '[agent/simulate] rate limit gagal:',
      error instanceof Error ? error.message : error,
    );
    return jsonResponse({ error_code: 'AGENT_UNAVAILABLE' }, 502);
  }

  let run: AgentRunRow;
  try {
    const active = await getActiveRunLock();
    if (active) {
      return jsonResponse({ error_code: 'SIMULATION_IN_PROGRESS' }, 409);
    }
    run = await createAgentRun({
      batchId: makeBatchId(),
      managerInstruction: instruction,
      agentMode: 'AGENT',
      modelName: process.env.GEMINI_MODEL?.trim() || 'gemini-3.6-flash',
      ipHash,
    });
  } catch (error) {
    console.error(
      '[agent/simulate] gagal menyiapkan run:',
      error instanceof Error ? error.message : error,
    );
    return jsonResponse({ error_code: 'AGENT_UNAVAILABLE' }, 502);
  }

  let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;
  let clientDisconnected = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controllerRef = controller;
    },
    cancel() {
      // Klien memutus koneksi: stop enqueue, tapi loop tetap lanjut.
      clientDisconnected = true;
      controllerRef = null;
    },
  });

  const onAbort = () => {
    clientDisconnected = true;
  };
  if (request.signal.aborted) {
    clientDisconnected = true;
  } else {
    request.signal.addEventListener('abort', onAbort, { once: true });
  }

  const enqueue = (chunk: Uint8Array) => {
    if (clientDisconnected || !controllerRef) return;
    try {
      controllerRef.enqueue(chunk);
    } catch {
      clientDisconnected = true;
    }
  };

  const emitStream = (event: SseEvent) => {
    if (clientDisconnected || !controllerRef) return;
    emitSse(event, enqueue);
  };

  const closeStream = () => {
    const controller = controllerRef;
    if (!clientDisconnected && controller) {
      try {
        controller.close();
      } catch {
        /* stream sudah tertutup/dibatalkan */
      }
    }
    controllerRef = null;
  };

  const traceWrite = async (entry: AgentTraceEntry) => {
    try {
      await appendAgentRunTrace(run.run_id, entry);
    } catch (error) {
      console.error(
        '[agent/simulate] gagal menulis trace:',
        error instanceof Error ? error.message : error,
      );
    }
  };

  const work = (async () => {
    let startedEmitted = false;
    try {
      const client = createLlmClientFromEnv();
      const store = createSupabaseAgentStore(supabaseAdmin);
      const executor = createToolExecutor({
        store,
        runId: run.run_id,
        batchId: run.batch_id,
      });

      const result = await runAgentLoop({
        runId: run.run_id,
        batchId: run.batch_id,
        instruction,
        client,
        executor,
        onEvent: async (event) => {
          if (event.event === 'run_started') startedEmitted = true;
          await traceWrite(event);
          emitStream(event);
        },
        onTraceEvent: async (event) => {
          await traceWrite(event);
        },
      });

      try {
        await finishAgentRun(run.run_id, {
          status: result.status,
          errorCode: result.status === 'COMPLETED' ? null : (result.errorCode ?? 'AGENT_UNAVAILABLE'),
          durationMs: result.durationMs,
          executiveSummary: result.executiveSummary ?? null,
          parsedCostShocks: result.parsedCostShocks ?? null,
          routeFilter: result.routeFilter ?? null,
          simulationId: result.simulationId ?? null,
          toolCallsCount: result.toolCallsCount,
        });
      } catch (error) {
        console.error(
          '[agent/simulate] gagal finalisasi agent_runs:',
          error instanceof Error ? error.message : error,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[agent/simulate] loop gagal:', message);
      const durationMs = Math.max(0, Date.now() - Date.parse(run.started_at || new Date().toISOString()));
      if (!startedEmitted) {
        const started: SseEvent = {
          event: 'run_started',
          run_id: run.run_id,
          batch_id: run.batch_id,
        };
        await traceWrite(started);
        emitStream(started);
      }
      const failed: SseEvent = {
        event: 'run_failed',
        run_id: run.run_id,
        error_code: 'AGENT_UNAVAILABLE',
        message: 'Layanan AI tidak tersedia. Silakan coba lagi atau jalankan mode fallback.',
      };
      await traceWrite(failed);
      emitStream(failed);
      try {
        await finishAgentRun(run.run_id, {
          status: 'FAILED',
          errorCode: 'AGENT_UNAVAILABLE',
          durationMs: Number.isFinite(durationMs) ? durationMs : 0,
          toolCallsCount: 0,
        });
      } catch (finishError) {
        console.error(
          '[agent/simulate] gagal mencatat status FAILED:',
          finishError instanceof Error ? finishError.message : finishError,
        );
      }
    } finally {
      request.signal.removeEventListener('abort', onAbort);
      closeStream();
    }
  })();

  // Loop tidak boleh bergantung pada stream: `after` menahan invocation sampai
  // pekerjaan dan flush trace terakhir selesai, termasuk setelah klien putus.
  after(
    work.catch((err) => {
      console.error(
        '[agent/simulate] pekerjaan background gagal:',
        err instanceof Error ? err.message : err,
      );
    }),
  );

  return new Response(stream, { headers: SSE_HEADERS });
}
