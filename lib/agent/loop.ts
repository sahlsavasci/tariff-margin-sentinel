/**
 * Loop agen manual (PRD 9.3) yang provider-agnostik lewat LlmClient.
 * Implementasi default provider: Gemini (lib/agent/llm/gemini.ts).
 *
 * Invariant yang dijaga:
 * - model tidak pernah menentukan angka tersimpan; angka berasal dari
 *   executor deterministik (lib/calc + simulations) yang di-inject.
 * - hanya 3 tool yang dideklarasikan, urutan wajib ditegakkan.
 * - temperature 0 dan model dari env (diatur di klien provider).
 * - maksimal 6 putaran, timeout total 50 detik, satu retry jaringan di klien.
 * - agent_note/summary_note divalidasi server; gagal pertama -> error ke
 *   model, gagal kedua -> kalimat netral (agent_note) / dibuang (summary_note).
 * - `candidates[0].content` mentah dipertahankan utuh antar-putaran.
 */

import type { ZodError } from 'zod';

import {
  CreateStagingRateProposalArgsSchema,
  EvaluateRouteOptionsArgsSchema,
  GetRouteCostDataArgsSchema,
  ToolNameSchema,
  type CostShockInput,
  type CreateStagingRateProposalArgs,
  type ErrorCode,
  type SseEvent,
} from '../schemas';
import { AgentToolError } from './errors';
import type { LlmClient, LlmMessage, LlmToolCall } from './llm/types';
import { SYSTEM_PROMPT } from './system-prompt';
import { AGENT_TOOL_DECLARATIONS } from './tools';
import type {
  AgentToolResult,
  CreateStagingRateProposalResult,
  EvaluateRouteOptionsResult,
  StagingToolContext,
  ToolExecutor,
} from './tool-executor';
import {
  NEUTRAL_AGENT_NOTE,
  validateAgentNote,
  validateSummaryNote,
} from './validate-note';

export { AgentToolError };
export type {
  AgentToolResult,
  CreateStagingRateProposalResult,
  EvaluateRouteOptionsResult,
};

export const AGENT_TIMEOUT_MS = 50_000;
export const AGENT_MAX_ROUNDS = 6;

export type AgentTraceEvent = SseEvent;

export type AgentToolExecutor = ToolExecutor;
export type CreateStagingContext = StagingToolContext;

type ExpectedToolName =
  | 'get_route_cost_data'
  | 'evaluate_route_options'
  | 'create_staging_rate_proposal';

const MISSING_SHOCK_MESSAGE =
  'Instruksi belum menyebut besaran kenaikan biaya, misalnya "solar naik 20%". Tambahkan besarannya lalu jalankan lagi.';

const MISSING_SHOCK_REMINDER =
  'Jika instruksi tidak menyebut besaran kenaikan biaya, jangan panggil evaluate_route_options dan jangan menebak. Jika ada, lanjutkan.';

const PLAN_REQUIRED_MESSAGE =
  'Rencana kerja belum ditulis. Tulis rencana 3-5 langkah terlebih dahulu sebelum memanggil tool apa pun.';

/**
 * Placeholder yang lolos skema panjang `create_staging_rate_proposal` saat
 * `summary_note` sudah ditolak dua kali. Nilai ini tidak pernah ditampilkan
 * atau disimpan: `staging.ts` melewati validasi saat summaryNoteRejected dan
 * ringkasan eksekutif hanya memakai template server.
 */
const REJECTED_SUMMARY_PLACEHOLDER =
  'Ringkasan agen dibuang karena tidak lolos validasi server.';

/** Pengganti catatan yang ditolak validator di event trace (tidak pernah disimpan). */
const REDACTED_NOTE = '[ditolak validator]';

/**
 * Ganti kolom catatan yang berupa string dengan placeholder valid agar
 * validasi struktur (simulation_id, selections, route_id, opsi, duplikat)
 * bisa dibedakan dari kegagalan panjang/isi catatan. Catatan asli tetap
 * diperiksa terpisah oleh validateAgentNote/validateSummaryNote.
 */
function sanitizeNoteFieldsForStructure(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return value;
  }
  const record = value as Record<string, unknown>;
  const next: Record<string, unknown> = { ...record };
  if (typeof next.summary_note === 'string') {
    next.summary_note = REJECTED_SUMMARY_PLACEHOLDER;
  }
  if (Array.isArray(next.selections)) {
    next.selections = next.selections.map((selection) => {
      if (typeof selection !== 'object' || selection === null || Array.isArray(selection)) {
        return selection;
      }
      const copy: Record<string, unknown> = { ...(selection as Record<string, unknown>) };
      if (typeof copy.agent_note === 'string') {
        copy.agent_note = NEUTRAL_AGENT_NOTE;
      }
      return copy;
    });
  }
  return next;
}

export interface AgentLoopOptions {
  runId: string;
  batchId: string;
  instruction: string;
  client: LlmClient;
  executor: AgentToolExecutor;
  /** Event SSE resmi (PRD 9.3), juga ditulis ke trace oleh pemanggil. */
  onEvent: (event: SseEvent) => void | Promise<void>;
  /** Event tambahan yang hanya dicatat di trace (mis. summary_note_rejected). */
  onTraceEvent?: (event: AgentTraceEvent) => void | Promise<void>;
  maxRounds?: number;
  timeoutMs?: number;
  now?: () => number;
}

export interface AgentLoopResult {
  status: 'COMPLETED' | 'FAILED';
  errorCode?: ErrorCode;
  errorMessage?: string;
  executiveSummary?: string;
  parsedCostShocks?: CostShockInput;
  routeFilter?: string;
  simulationId?: string;
  toolCallsCount: number;
  summaryNoteRejected: boolean;
  agentNoteRejectedRoutes: string[];
  durationMs: number;
}

class LoopTimeoutError extends Error {
  constructor() {
    super('AGENT_LOOP_TIMEOUT');
    this.name = 'LoopTimeoutError';
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
}

function formatZodError(error: ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.map(String).join('.');
      return `${path || 'argumen'}: ${issue.message}`;
    })
    .join('; ');
}

function asArgsRecord(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return { value };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function buildExecutiveSummaryTemplate(
  lowRiskCount: number,
  highRiskCount: number,
  routeIds: readonly string[],
): string {
  const routeList = routeIds.length > 0 ? routeIds.join(', ') : '-';
  return `Sentinel menyiapkan usulan untuk ${routeIds.length} rute (${routeList}): ${lowRiskCount} LOW_RISK dan ${highRiskCount} HIGH_RISK. Semua usulan tetap menunggu keputusan manusia di Approval Gate.`;
}

function appendToolError(messages: LlmMessage[], call: LlmToolCall, message: string): void {
  messages.push({
    role: 'tool',
    toolCallId: call.id,
    name: call.name || 'unknown',
    content: JSON.stringify({ error: message }),
  });
}

function appendToolSuccess(
  messages: LlmMessage[],
  call: LlmToolCall,
  result: AgentToolResult,
): void {
  messages.push({
    role: 'tool',
    toolCallId: call.id,
    name: call.name,
    content: JSON.stringify({ ok: true, summary: result.summary, data: result.data }),
  });
}

type Stage = 0 | 1 | 2;

export async function runAgentLoop(options: AgentLoopOptions): Promise<AgentLoopResult> {
  const {
    runId,
    batchId,
    instruction,
    client,
    executor,
    onEvent,
    onTraceEvent,
    maxRounds = AGENT_MAX_ROUNDS,
    timeoutMs = AGENT_TIMEOUT_MS,
    now = () => Date.now(),
  } = options;

  const startedAt = now();
  const deadline = startedAt + timeoutMs;
  let timedOut = false;

  const messages: LlmMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: instruction },
  ];

  let stage: Stage = 0;
  let planEmitted = false;
  let toolCallsCount = 0;
  let routeFilter: string | undefined;
  let parsedCostShocks: CostShockInput | undefined;
  let simulationId: string | undefined;
  let lowRiskCount = 0;
  let highRiskCount = 0;
  let stagedRouteIds: string[] = [];
  let finalSummaryNote: string | null = null;
  let summaryNoteRejected = false;
  let summaryRejectionLogged = false;
  let summaryFailures = 0;
  const agentNoteFailures = new Map<string, number>();
  const agentNoteRejected: Record<string, boolean> = {};
  const nudgedStages = new Set<Stage>();

  const emit = async (event: SseEvent): Promise<void> => {
    await onEvent(event);
  };

  const emitTrace = async (event: AgentTraceEvent): Promise<void> => {
    if (onTraceEvent) {
      await onTraceEvent(event);
      return;
    }
    // Kompatibilitas pemanggil lama: bila onTraceEvent tidak diberikan,
    // event trace tambahan tetap diteruskan ke callback utama.
    await onEvent(event);
  };

  const makeBaseResult = () => ({
    parsedCostShocks,
    routeFilter,
    simulationId,
    toolCallsCount,
    summaryNoteRejected,
    agentNoteRejectedRoutes: Object.keys(agentNoteRejected),
    durationMs: Math.max(0, now() - startedAt),
  });

  const fail = async (
    errorCode: ErrorCode,
    message: string,
  ): Promise<AgentLoopResult> => {
    await emit({
      event: 'run_failed',
      data: { run_id: runId, error_code: errorCode, message },
    });
    return {
      status: 'FAILED',
      errorCode,
      errorMessage: message,
      ...makeBaseResult(),
    };
  };

  const completeRun = async (): Promise<AgentLoopResult> => {
    const template = buildExecutiveSummaryTemplate(
      lowRiskCount,
      highRiskCount,
      stagedRouteIds,
    );
    const executiveSummary =
      !summaryNoteRejected && finalSummaryNote
        ? `${template} ${finalSummaryNote}`
        : template;
    await emit({
      event: 'summary',
      data: { executive_summary: executiveSummary },
    });
    const durationMs = Math.max(0, now() - startedAt);
    await emit({
      event: 'run_completed',
      data: { run_id: runId, duration_ms: durationMs },
    });
    return {
      status: 'COMPLETED',
      executiveSummary,
      ...makeBaseResult(),
      durationMs,
    };
  };

  const callModel = async (): Promise<Awaited<ReturnType<LlmClient['generate']>>> => {
    const remaining = deadline - now();
    if (remaining <= 0) throw new LoopTimeoutError();
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          controller.abort();
          reject(new LoopTimeoutError());
        }, remaining);
      });
      const result = await Promise.race([
        client.generate({
          messages,
          tools: AGENT_TOOL_DECLARATIONS,
          signal: controller.signal,
        }),
        timeoutPromise,
      ]);
      if (timedOut || now() >= deadline) throw new LoopTimeoutError();
      return result;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };

  const checkDeadline = (): void => {
    if (now() >= deadline) throw new LoopTimeoutError();
  };

  /** Batas 50 dtk berlaku total, termasuk saat executor DB berjalan. */
  const withDeadline = async <T>(start: () => Promise<T>): Promise<T> => {
    checkDeadline();
    const remaining = deadline - now();
    if (remaining <= 0) throw new LoopTimeoutError();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          reject(new LoopTimeoutError());
        }, remaining);
      });
      return await Promise.race([start(), timeoutPromise]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };

  await emit({
    event: 'run_started',
    data: { run_id: runId, batch_id: batchId },
  });

  try {
    for (let round = 1; round <= maxRounds; round += 1) {
      checkDeadline();
      const response = await callModel();

      if (response.toolCalls.length === 0) {
        const text = response.text?.trim() ?? '';
        if (text.length > 0 && !planEmitted) {
          await emit({ event: 'plan', data: { text } });
          planEmitted = true;
        }

        if (stage === 0) {
          if (nudgedStages.has(0)) {
            return fail('INSTRUCTION_MISSING_SHOCK', MISSING_SHOCK_MESSAGE);
          }
          nudgedStages.add(0);
          messages.push({
            role: 'assistant',
            content: response.text,
            toolCalls: [],
            ...(response.rawContent !== undefined ? { rawContent: response.rawContent } : {}),
          });
          messages.push({
            role: 'user',
            content: MISSING_SHOCK_REMINDER,
          });
          continue;
        }

        if (stage === 1) {
          if (nudgedStages.has(1)) {
            return fail('INSTRUCTION_MISSING_SHOCK', MISSING_SHOCK_MESSAGE);
          }
          nudgedStages.add(1);
          messages.push({
            role: 'assistant',
            content: response.text,
            toolCalls: [],
            ...(response.rawContent !== undefined ? { rawContent: response.rawContent } : {}),
          });
          messages.push({
            role: 'user',
            content: MISSING_SHOCK_REMINDER,
          });
          continue;
        }

        if (nudgedStages.has(2)) {
          return fail(
            'AGENT_UNAVAILABLE',
            'Agen tidak memanggil create_staging_rate_proposal setelah evaluasi.',
          );
        }
        nudgedStages.add(2);
        messages.push({
          role: 'assistant',
          content: response.text,
          toolCalls: [],
          ...(response.rawContent !== undefined ? { rawContent: response.rawContent } : {}),
        });
        messages.push({
          role: 'user',
          content: 'Panggil create_staging_rate_proposal satu kali untuk semua rute.',
        });
        continue;
      }

      const responseText = response.text?.trim() ?? '';
      if (responseText.length > 0 && !planEmitted) {
        await emit({ event: 'plan', data: { text: responseText } });
        planEmitted = true;
      }
      messages.push({
        role: 'assistant',
        content: response.text,
        toolCalls: response.toolCalls,
        ...(response.rawContent !== undefined ? { rawContent: response.rawContent } : {}),
      });

      if (!planEmitted) {
        for (const call of response.toolCalls) {
          appendToolError(messages, call, PLAN_REQUIRED_MESSAGE);
        }
        continue;
      }

      for (const call of response.toolCalls) {
        const parsedTool = ToolNameSchema.safeParse(call.name);
        if (!parsedTool.success) {
          appendToolError(
            messages,
            call,
            `Tool "${call.name}" tidak dideklarasikan. Hanya 3 tool resmi yang boleh dipakai.`,
          );
          continue;
        }
        const toolName = parsedTool.data;
        const expected: ExpectedToolName | null =
          stage === 0
            ? 'get_route_cost_data'
            : stage === 1
              ? 'evaluate_route_options'
              : stage === 2
                ? 'create_staging_rate_proposal'
                : null;
        if (expected !== toolName) {
          appendToolError(
            messages,
            call,
            expected
              ? `Urutan tool salah. Tool berikutnya yang diizinkan: ${expected}.`
              : 'Semua tool wajib sudah dipanggil. Tutup dengan ringkasan singkat.',
          );
          continue;
        }

        if (toolName === 'get_route_cost_data') {
          const parsedArgs = GetRouteCostDataArgsSchema.safeParse(call.arguments);
          if (!parsedArgs.success) {
            appendToolError(
              messages,
              call,
              `Argumen get_route_cost_data tidak valid: ${formatZodError(parsedArgs.error)}`,
            );
            continue;
          }
          toolCallsCount += 1;
          const step = toolCallsCount;
          await emit({
            event: 'tool_call',
            data: {
              step,
              tool_name: toolName,
              args: asArgsRecord(parsedArgs.data),
            },
          });
          let result: AgentToolResult;
          try {
            result = await withDeadline(() => executor.getRouteCostData(parsedArgs.data));
          } catch (error) {
            if (error instanceof AgentToolError) {
              await emit({
                event: 'tool_result',
                data: {
                  step,
                  tool_name: toolName,
                  summary: `Gagal: ${error.message}`,
                },
              });
              appendToolError(messages, call, error.message);
              continue;
            }
            throw error;
          }
          await emit({
            event: 'tool_result',
            data: { step, tool_name: toolName, summary: result.summary },
          });
          appendToolSuccess(messages, call, result);
          if (parsedArgs.data.route_filter !== undefined) {
            routeFilter = parsedArgs.data.route_filter;
          }
          stage = 1;
          continue;
        }

        if (toolName === 'evaluate_route_options') {
          const parsedArgs = EvaluateRouteOptionsArgsSchema.safeParse(call.arguments);
          if (!parsedArgs.success) {
            appendToolError(
              messages,
              call,
              `Argumen evaluate_route_options tidak valid: ${formatZodError(parsedArgs.error)}`,
            );
            continue;
          }
          if (Object.values(parsedArgs.data.cost_shocks).every((value) => value === 0)) {
            return fail('INSTRUCTION_MISSING_SHOCK', MISSING_SHOCK_MESSAGE);
          }
          toolCallsCount += 1;
          const step = toolCallsCount;
          await emit({
            event: 'tool_call',
            data: {
              step,
              tool_name: toolName,
              args: asArgsRecord(parsedArgs.data),
            },
          });
          let result: EvaluateRouteOptionsResult;
          try {
            result = await withDeadline(() => executor.evaluateRouteOptions(parsedArgs.data));
          } catch (error) {
            if (error instanceof AgentToolError) {
              await emit({
                event: 'tool_result',
                data: {
                  step,
                  tool_name: toolName,
                  summary: `Gagal: ${error.message}`,
                },
              });
              appendToolError(messages, call, error.message);
              continue;
            }
            throw error;
          }
          await emit({
            event: 'tool_result',
            data: { step, tool_name: toolName, summary: result.summary },
          });
          appendToolSuccess(messages, call, result);
          simulationId = result.simulationId;
          parsedCostShocks = result.costShocks;
          if (parsedArgs.data.route_filter !== undefined) {
            routeFilter = parsedArgs.data.route_filter;
          } else if (result.routeFilter !== undefined) {
            routeFilter = result.routeFilter;
          }
          stage = 2;
          continue;
        }

        // create_staging_rate_proposal
        const structuralParsed = CreateStagingRateProposalArgsSchema.safeParse(
          sanitizeNoteFieldsForStructure(call.arguments),
        );
        if (!structuralParsed.success) {
          const originalParsed = CreateStagingRateProposalArgsSchema.safeParse(call.arguments);
          const errorToReport = originalParsed.success
            ? structuralParsed.error
            : originalParsed.error;
          appendToolError(
            messages,
            call,
            `Argumen create_staging_rate_proposal tidak valid: ${formatZodError(errorToReport)}`,
          );
          continue;
        }
        const args = structuralParsed.data;
        const rawArgs = call.arguments as Record<string, unknown>;
        const rawSelections = rawArgs.selections as Array<Record<string, unknown>>;
        const selections = args.selections.map((selection, index) => ({
          ...selection,
          agent_note:
            typeof rawSelections[index]?.agent_note === 'string'
              ? (rawSelections[index].agent_note as string)
              : selection.agent_note,
        }));
        const rawSummaryNote =
          typeof rawArgs.summary_note === 'string'
            ? rawArgs.summary_note
            : args.summary_note;
        const rejectionMessages: string[] = [];
        const rejectedAgentNoteIndexes = new Set<number>();

        for (let i = 0; i < selections.length; i += 1) {
          const selection = selections[i];
          const validation = validateAgentNote(selection.agent_note);
          if (validation.ok) continue;
          rejectedAgentNoteIndexes.add(i);
          const failures = (agentNoteFailures.get(selection.route_id) ?? 0) + 1;
          agentNoteFailures.set(selection.route_id, failures);
          if (failures >= 2) {
            selections[i] = { ...selection, agent_note: NEUTRAL_AGENT_NOTE };
            agentNoteRejected[selection.route_id] = true;
          } else {
            rejectionMessages.push(`${selection.route_id}: ${validation.message}`);
          }
        }

        const summaryValidation = validateSummaryNote(rawSummaryNote);
        if (!summaryValidation.ok) {
          summaryFailures += 1;
          if (summaryFailures >= 2) {
            summaryNoteRejected = true;
          } else {
            rejectionMessages.push(`summary_note: ${summaryValidation.message}`);
          }
        }

        if (summaryNoteRejected && !summaryRejectionLogged) {
          summaryRejectionLogged = true;
          await emitTrace({
            event: 'summary_note_rejected',
            data: { message: 'summary_note gagal validasi dua kali dan dibuang.' },
          });
        }

        toolCallsCount += 1;
        const step = toolCallsCount;
        await emit({
          event: 'tool_call',
          data: {
            step,
            tool_name: toolName,
            args: asArgsRecord({
              simulation_id: args.simulation_id,
              selections: selections.map((selection, index) => ({
                ...selection,
                agent_note: rejectedAgentNoteIndexes.has(index)
                  ? REDACTED_NOTE
                  : selection.agent_note,
              })),
              summary_note:
                summaryNoteRejected || !summaryValidation.ok
                  ? REDACTED_NOTE
                  : rawSummaryNote,
            }),
          },
        });

        if (rejectionMessages.length > 0) {
          const message = `Validasi teks gagal: ${rejectionMessages.join(' | ')}`;
          await emit({
            event: 'tool_result',
            data: {
              step,
              tool_name: toolName,
              summary: 'Validasi teks gagal; perbaiki agent_note/summary_note tanpa angka.',
            },
          });
          appendToolError(messages, call, message);
          continue;
        }

        if (!summaryNoteRejected && summaryValidation.ok) {
          finalSummaryNote = rawSummaryNote;
        }

        const executeArgs: CreateStagingRateProposalArgs = {
          simulation_id: args.simulation_id,
          selections,
          summary_note: summaryNoteRejected
            ? REJECTED_SUMMARY_PLACEHOLDER
            : rawSummaryNote,
        };
        let result: CreateStagingRateProposalResult;
        try {
          result = await withDeadline(() =>
            executor.createStagingRateProposal(executeArgs, {
              agentNoteRejected: { ...agentNoteRejected },
              summaryNoteRejected,
            }),
          );
        } catch (error) {
          if (error instanceof AgentToolError) {
            await emit({
              event: 'tool_result',
              data: {
                step,
                tool_name: toolName,
                summary: `Gagal: ${error.message}`,
              },
            });
            appendToolError(messages, call, error.message);
            continue;
          }
          throw error;
        }

        await emit({
          event: 'tool_result',
          data: { step, tool_name: toolName, summary: result.summary },
        });
        appendToolSuccess(messages, call, result);
        simulationId = result.simulationId;
        lowRiskCount = result.lowRiskCount;
        highRiskCount = result.highRiskCount;
        stagedRouteIds = selections.map((selection) => selection.route_id);
        await emit({
          event: 'staging_created',
          data: {
            simulation_id: result.simulationId,
            low_risk_count: result.lowRiskCount,
            high_risk_count: result.highRiskCount,
          },
        });
        return completeRun();
      }
    }

    return fail(
      'AGENT_UNAVAILABLE',
      'Agen tidak menyelesaikan simulasi dalam batas putaran yang diizinkan.',
    );
  } catch (error) {
    if (error instanceof LoopTimeoutError || timedOut || isAbortError(error)) {
      return fail('AGENT_TIMEOUT', 'Agen melebihi batas waktu. Silakan coba lagi.');
    }
    console.error('[agent/loop] kegagalan layanan agen:', errorMessage(error));
    return fail(
      'AGENT_UNAVAILABLE',
      'Layanan AI tidak tersedia. Silakan coba lagi atau jalankan mode fallback.',
    );
  }
}
