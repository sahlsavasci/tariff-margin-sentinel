/**
 * Spike SSE T-03: route handler + loop dummy yang menulis setiap event ke
 * `agent_runs.trace` (PRD 9.3, AC-14).
 *
 * Perilaku yang diuji di sini:
 * - stream SSE mengalir bertahap;
 * - setiap event ditulis ke database saat terjadi lewat antrian
 *   `appendAgentRunTrace` di lib/db/server.ts;
 * - klien putus tidak menghentikan loop maupun penulisan trace. Loop dan
 *   penulisan trace sengaja TIDAK memakai `request.signal`; `request.signal`
 *   hanya menandai `clientDisconnected` agar enqueue ke stream berhenti;
 * - `after()` (next/server) menahan invocation tetap hidup setelah respons
 *   selesai/klien putus sampai loop dummy selesai.
 *
 * Loop ini dummy: tidak memanggil Gemini, tidak menulis route/staging, dan
 * tidak memakai angka tarif.
 */

import { after } from 'next/server';

import {
  appendAgentRunTrace,
  createAgentRun,
  type AgentRunRow,
} from '@/lib/db/server';
import type { SseEvent } from '@/lib/schemas';

// catatan: `export const runtime = 'nodejs'` tidak boleh dipakai bersama
// nextConfig.cacheComponents di Next 16; runtime default route handler adalah Node.js.
export const maxDuration = 60;

const SSE_HEADERS = {
  'Content-Type': 'text/event-stream',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no',
} as const;

function makeBatchId(now = new Date()): string {
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return (
    `BATCH-${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}` +
    `-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`
  );
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

interface StreamContext {
  emit: (event: SseEvent) => void;
}

async function runDummyLoop(run: AgentRunRow, ctx: StreamContext): Promise<void> {
  const startedAt = Date.now();
  const duration = () => Date.now() - startedAt;

  try {
    const steps: Array<{ delayMs: number; event: SseEvent }> = [
      {
        delayMs: 0,
        event: {
          event: 'run_started',
          run_id: run.run_id,
          batch_id: run.batch_id,
        },
      },
      {
        delayMs: 400,
        event: {
          event: 'plan',
          text: 'Loop dummy: membaca data biaya rute, lalu menyiapkan ringkasan tanpa angka.',
        },
      },
      {
        delayMs: 400,
        event: {
          event: 'tool_call',
          step: 1,
          tool_name: 'get_route_cost_data',
          args: {},
        },
      },
      {
        delayMs: 400,
        event: {
          event: 'tool_result',
          step: 1,
          tool_name: 'get_route_cost_data',
          summary: 'Loop dummy menerima data rute contoh untuk keperluan uji stream.',
        },
      },
      {
        delayMs: 400,
        event: {
          event: 'summary',
          executive_summary:
            'Uji stream loop dummy selesai. Event tercatat di jejak eksekusi agen.',
        },
      },
    ];

    for (const step of steps) {
      if (step.delayMs > 0) await sleep(step.delayMs);
      await appendAgentRunTrace(run.run_id, step.event);
      ctx.emit(step.event);
    }

    const durationMs = duration();
    const completed: SseEvent = {
      event: 'run_completed',
      run_id: run.run_id,
      duration_ms: durationMs,
    };
    await appendAgentRunTrace(run.run_id, completed, {
      status: 'COMPLETED',
      durationMs,
    });
    ctx.emit(completed);
  } catch (err) {
    const durationMs = duration();
    const message = err instanceof Error ? err.message : 'Kesalahan tidak dikenal.';
    console.error('[agent/simulate] loop dummy gagal:', message);

    const failed: SseEvent = {
      event: 'run_failed',
      run_id: run.run_id,
      error_code: 'AGENT_UNAVAILABLE',
      message: 'Simulasi gagal diselesaikan.',
    };
    try {
      await appendAgentRunTrace(run.run_id, failed, {
        status: 'FAILED',
        errorCode: 'AGENT_UNAVAILABLE',
        durationMs,
      });
    } catch (writeErr) {
      console.error(
        '[agent/simulate] gagal mencatat status FAILED:',
        writeErr instanceof Error ? writeErr.message : writeErr,
      );
    }
    ctx.emit(failed);
  }
}

export async function POST(request: Request) {
  let run: AgentRunRow;
  try {
    run = await createAgentRun({
      batchId: makeBatchId(),
      managerInstruction: 'Loop dummy SSE (spike T-03): uji stream dan trace agent_runs.',
      agentMode: 'AGENT',
      modelName: process.env.GEMINI_MODEL?.trim() || 'dummy-loop',
      ipHash: 'local-dummy',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal membuat agent run.';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const encoder = new TextEncoder();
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

  const emit = (event: SseEvent) => {
    if (clientDisconnected || !controllerRef) return;
    try {
      controllerRef.enqueue(
        encoder.encode(`event: ${event.event}\ndata: ${JSON.stringify(event)}\n\n`),
      );
    } catch {
      clientDisconnected = true;
    }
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

  const work = (async () => {
    try {
      await runDummyLoop(run, { emit });
    } finally {
      request.signal.removeEventListener('abort', onAbort);
      closeStream();
    }
  })();

  // Loop tidak boleh bergantung pada stream: `after` menahan invocation sampai
  // pekerjaan dan flush trace terakhir selesai, termasuk setelah klien putus.
  // `work` sudah menangani semua error, jadi tidak menghasilkan unhandled
  // rejection; `.catch` ini hanya pengaman tambahan.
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
