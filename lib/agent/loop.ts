/**
 * Loop agen manual (PRD 9.3) yang provider-agnostik lewat LlmClient.
 * Implementasi default provider: OpenRouter (lib/agent/llm/openrouter.ts).
 *
 * Invariant yang dijaga:
 * - model tidak pernah menentukan angka tersimpan; angka berasal dari
 *   executor deterministik (lib/calc + simulations) yang di-inject.
 * - hanya 3 tool yang dideklarasikan, urutan wajib ditegakkan.
 * - temperature 0 dan model dari env (diatur di klien provider).
 * - maksimal 6 putaran, timeout total 50 detik, satu retry jaringan di klien.
 * - agent_note/summary_note divalidasi server; gagal pertama -> error ke
 *   model, gagal kedua -> kalimat netral (agent_note) / dibuang (summary_note).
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
  type EvaluateRouteOptionsArgs,
  type GetRouteCostDataArgs,
  type SseEvent,
} from '../schemas';
import type { LlmClient, LlmMessage, LlmToolCall } from './llm/types';
import { SYSTEM_PROMPT } from './system-prompt';
import { AGENT_TOOL_DECLARATIONS } from './tools';
import {
  NEUTRAL_AGENT_NOTE,
  validateAgentNote,
  validateSummaryNote,
} from './validate-note';

export const AGENT_TIMEOUT_MS = 50_000;
export const AGENT_MAX_ROUNDS = 6;

type ExpectedToolName =
  | 'get_route_cost_data'
  | 'evaluate_route_options'
  | 'create_staging_rate_proposal';

const MISSING_SHOCK_MESSAGE =
  'Instruksi belum menyebut besaran kenaikan biaya yang dibutuhkan untuk evaluasi.';

/** Error domain yang boleh dikembalikan ke model (bukan kegagalan layanan). */
export class AgentToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AgentToolError';
  }
}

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

export interface CreateStagingContext {
  agentNoteRejected: Record<string, boolean>;
  summaryNoteRejected: boolean;
}

/** Executor deterministik (DB + lib/calc). Tidak boleh memakai model untuk angka. */
export interface AgentToolExecutor {
  getRouteCostData(args: GetRouteCostDataArgs): Promise<AgentToolResult>;
  evaluateRouteOptions(args: EvaluateRouteOptionsArgs): Promise<EvaluateRouteOptionsResult>;
  createStagingRateProposal(
    args: CreateStagingRateProposalArgs,
    context: CreateStagingContext,
  ): Promise<CreateStagingRateProposalResult>;
}

export interface AgentLoopOptions {
  runId: string;
  batchId: string;
  instruction: string;
  client: LlmClient;
  executor: AgentToolExecutor;
  onEvent: (event: SseEvent) => void | Promise<void>;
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

function buildExecutiveSummaryTemplate(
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

type Stage = 0 | 1 | 2 | 3;

export async function runAgentLoop(options: AgentLoopOptions): Promise<AgentLoopResult> {
  const {
    runId,
    batchId,
    instruction,
    client,
    executor,
    onEvent,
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
  let summaryFailures = 0;
  const agentNoteFailures = new Map<string, number>();
  const agentNoteRejected: Record<string, boolean> = {};
  const nudgedStages = new Set<Stage>();

  const emit = async (event: SseEvent): Promise<void> => {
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
      run_id: runId,
      error_code: errorCode,
      message,
    });
    return {
      status: 'FAILED',
      errorCode,
      errorMessage: message,
      ...makeBaseResult(),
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

  await emit({ event: 'run_started', run_id: runId, batch_id: batchId });

  try {
    for (let round = 1; round <= maxRounds; round += 1) {
      const response = await callModel();

      if (response.toolCalls.length === 0) {
        const text = response.text?.trim() ?? '';
        if (text.length > 0 && !planEmitted && stage < 3) {
          await emit({ event: 'plan', text });
          planEmitted = true;
        }

        if (stage === 3) {
          const template = buildExecutiveSummaryTemplate(
            lowRiskCount,
            highRiskCount,
            stagedRouteIds,
          );
          const executiveSummary =
            !summaryNoteRejected && finalSummaryNote
              ? `${template} ${finalSummaryNote}`
              : template;
          await emit({ event: 'summary', executive_summary: executiveSummary });
          const durationMs = Math.max(0, now() - startedAt);
          await emit({ event: 'run_completed', run_id: runId, duration_ms: durationMs });
          return {
            status: 'COMPLETED',
            executiveSummary,
            ...makeBaseResult(),
            durationMs,
          };
        }

        if (stage === 0) {
          if (nudgedStages.has(0)) {
            return fail('INSTRUCTION_MISSING_SHOCK', MISSING_SHOCK_MESSAGE);
          }
          nudgedStages.add(0);
          messages.push({ role: 'assistant', content: response.text, toolCalls: [] });
          messages.push({
            role: 'user',
            content: 'Lanjutkan ke langkah tool berikutnya sesuai rencana.',
          });
          continue;
        }

        if (stage === 1) {
          return fail('INSTRUCTION_MISSING_SHOCK', MISSING_SHOCK_MESSAGE);
        }

        if (nudgedStages.has(2)) {
          return fail(
            'AGENT_UNAVAILABLE',
            'Agen tidak memanggil create_staging_rate_proposal setelah evaluasi.',
          );
        }
        nudgedStages.add(2);
        messages.push({ role: 'assistant', content: response.text, toolCalls: [] });
        messages.push({
          role: 'user',
          content: 'Panggil create_staging_rate_proposal satu kali untuk semua rute.',
        });
        continue;
      }

      if (
        response.text &&
        response.text.trim().length > 0 &&
        !planEmitted &&
        stage < 3
      ) {
        await emit({ event: 'plan', text: response.text.trim() });
        planEmitted = true;
      }
      messages.push({
        role: 'assistant',
        content: response.text,
        toolCalls: response.toolCalls,
      });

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
            step,
            tool_name: toolName,
            args: asArgsRecord(parsedArgs.data),
          });
          let result: AgentToolResult;
          try {
            result = await executor.getRouteCostData(parsedArgs.data);
          } catch (error) {
            if (error instanceof AgentToolError) {
              await emit({
                event: 'tool_result',
                step,
                tool_name: toolName,
                summary: `Gagal: ${error.message}`,
              });
              appendToolError(messages, call, error.message);
              continue;
            }
            throw error;
          }
          await emit({
            event: 'tool_result',
            step,
            tool_name: toolName,
            summary: result.summary,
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
          toolCallsCount += 1;
          const step = toolCallsCount;
          await emit({
            event: 'tool_call',
            step,
            tool_name: toolName,
            args: asArgsRecord(parsedArgs.data),
          });
          let result: EvaluateRouteOptionsResult;
          try {
            result = await executor.evaluateRouteOptions(parsedArgs.data);
          } catch (error) {
            if (error instanceof AgentToolError) {
              await emit({
                event: 'tool_result',
                step,
                tool_name: toolName,
                summary: `Gagal: ${error.message}`,
              });
              appendToolError(messages, call, error.message);
              continue;
            }
            throw error;
          }
          await emit({
            event: 'tool_result',
            step,
            tool_name: toolName,
            summary: result.summary,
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
        const parsedArgs = CreateStagingRateProposalArgsSchema.safeParse(call.arguments);
        if (!parsedArgs.success) {
          appendToolError(
            messages,
            call,
            `Argumen create_staging_rate_proposal tidak valid: ${formatZodError(parsedArgs.error)}`,
          );
          continue;
        }
        const args = parsedArgs.data;
        const selections = args.selections.map((selection) => ({ ...selection }));
        const rejectionMessages: string[] = [];

        for (let i = 0; i < selections.length; i += 1) {
          const selection = selections[i];
          const validation = validateAgentNote(selection.agent_note);
          if (validation.ok) continue;
          const failures = (agentNoteFailures.get(selection.route_id) ?? 0) + 1;
          agentNoteFailures.set(selection.route_id, failures);
          if (failures >= 2) {
            selections[i] = { ...selection, agent_note: NEUTRAL_AGENT_NOTE };
            agentNoteRejected[selection.route_id] = true;
          } else {
            rejectionMessages.push(`${selection.route_id}: ${validation.message}`);
          }
        }

        const summaryValidation = validateSummaryNote(args.summary_note);
        if (!summaryValidation.ok) {
          summaryFailures += 1;
          if (summaryFailures >= 2) {
            summaryNoteRejected = true;
          } else {
            rejectionMessages.push(`summary_note: ${summaryValidation.message}`);
          }
        }

        toolCallsCount += 1;
        const step = toolCallsCount;
        await emit({
          event: 'tool_call',
          step,
          tool_name: toolName,
          args: asArgsRecord(args),
        });

        if (rejectionMessages.length > 0) {
          const message = `Validasi teks gagal: ${rejectionMessages.join(' | ')}`;
          await emit({
            event: 'tool_result',
            step,
            tool_name: toolName,
            summary: 'Validasi teks gagal; perbaiki agent_note/summary_note tanpa angka.',
          });
          appendToolError(messages, call, message);
          continue;
        }

        if (!summaryNoteRejected && summaryValidation.ok) {
          finalSummaryNote = args.summary_note;
        }

        const executeArgs: CreateStagingRateProposalArgs = {
          ...args,
          selections,
        };
        let result: CreateStagingRateProposalResult;
        try {
          result = await executor.createStagingRateProposal(executeArgs, {
            agentNoteRejected: { ...agentNoteRejected },
            summaryNoteRejected,
          });
        } catch (error) {
          if (error instanceof AgentToolError) {
            await emit({
              event: 'tool_result',
              step,
              tool_name: toolName,
              summary: `Gagal: ${error.message}`,
            });
            appendToolError(messages, call, error.message);
            continue;
          }
          throw error;
        }

        await emit({
          event: 'tool_result',
          step,
          tool_name: toolName,
          summary: result.summary,
        });
        appendToolSuccess(messages, call, result);
        simulationId = result.simulationId;
        lowRiskCount = result.lowRiskCount;
        highRiskCount = result.highRiskCount;
        stagedRouteIds = selections.map((selection) => selection.route_id);
        await emit({
          event: 'staging_created',
          simulation_id: result.simulationId,
          low_risk_count: result.lowRiskCount,
          high_risk_count: result.highRiskCount,
        });
        stage = 3;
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
    return fail(
      'AGENT_UNAVAILABLE',
      `Layanan AI tidak tersedia: ${errorMessage(error)}`,
    );
  }
}
