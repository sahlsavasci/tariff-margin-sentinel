import { describe, expect, it } from 'vitest';

import { AgentToolError } from './errors';
import {
  AGENT_MAX_ROUNDS,
  runAgentLoop,
  type AgentToolExecutor,
  type AgentTraceEvent,
  type CreateStagingRateProposalResult,
  type EvaluateRouteOptionsResult,
} from './loop';
import type { LlmClient, LlmGenerateRequest, LlmGenerateResult } from './llm/types';
import type { SseEvent } from '../schemas';
import { NEUTRAL_AGENT_NOTE } from './validate-note';

function fakeClient(responses: LlmGenerateResult[]): {
  client: LlmClient;
  requests: LlmGenerateRequest[];
} {
  const requests: LlmGenerateRequest[] = [];
  let index = 0;
  const client: LlmClient = {
    provider: 'fake',
    model: 'fake-model',
    async generate(request) {
      requests.push(request);
      const response = responses[index];
      index += 1;
      if (!response) throw new Error('fake client kehabisan respons');
      return response;
    },
  };
  return { client, requests };
}

function fakeExecutor(overrides: Partial<AgentToolExecutor> = {}): AgentToolExecutor {
  return {
    async getRouteCostData() {
      return { summary: '6 rute ditemukan.', data: [{ route_id: 'RT-01' }] };
    },
    async evaluateRouteOptions(args): Promise<EvaluateRouteOptionsResult> {
      return {
        summary: 'Evaluasi selesai.',
        data: { simulation_id: 'sim-1' },
        simulationId: 'sim-1',
        costShocks: args.cost_shocks,
        routeFilter: args.route_filter,
      };
    },
    async createStagingRateProposal(args): Promise<CreateStagingRateProposalResult> {
      return {
        summary: 'Staging tersimpan.',
        data: { staging_count: args.selections.length },
        simulationId: args.simulation_id,
        lowRiskCount: 1,
        highRiskCount: 0,
      };
    },
    ...overrides,
  };
}

const VALID_AGENT_NOTE =
  'Klien sedang tender ulang vendor sehingga tarif ditahan sementara.';
const VALID_SUMMARY_NOTE =
  'Usulan ini menunggu persetujuan manajer sebelum tarif berlaku.';
const BAD_NOTE_WITH_WORD = 'Naikkan tarif sebesar lima persen untuk klien ini.';
const BAD_SUMMARY_WITH_WORD =
  'Ringkasan ini menyebut persen tanpa digit agar validator menolaknya.';
const SHOCKS = { fuel_pct: 20, toll_pct: 15, driver_maintenance_pct: 0, other_pct: 0 };

const GET_ROUTE_RESPONSE: LlmGenerateResult = {
  text: 'Rencana: ambil data, evaluasi, usulkan.',
  toolCalls: [{ id: 'c1', name: 'get_route_cost_data', arguments: { route_filter: 'FTL' } }],
  model: 'fake-model',
};
const EVALUATE_RESPONSE: LlmGenerateResult = {
  text: null,
  toolCalls: [
    {
      id: 'c2',
      name: 'evaluate_route_options',
      arguments: { cost_shocks: SHOCKS },
    },
  ],
  model: 'fake-model',
};
function stagingResponse(args: unknown, id = 'c3'): LlmGenerateResult {
  return {
    text: null,
    toolCalls: [{ id, name: 'create_staging_rate_proposal', arguments: args }],
    model: 'fake-model',
  };
}
const DONE_RESPONSE: LlmGenerateResult = {
  text: 'Selesai, menunggu keputusan manusia.',
  toolCalls: [],
  model: 'fake-model',
};

describe('runAgentLoop', () => {
  it('menjalankan urutan tiga tool, mempertahankan rawContent, dan ringkasan akhir', async () => {
    const rawContent = {
      role: 'model',
      parts: [{ text: 'Rencana.', thoughtSignature: 'sig-1' }],
    };
    const { client, requests } = fakeClient([
      { ...GET_ROUTE_RESPONSE, rawContent },
      EVALUATE_RESPONSE,
      stagingResponse({
        simulation_id: 'sim-1',
        selections: [
          {
            route_id: 'RT-01',
            selected_option: 'CONTRACT_CAPPED',
            agent_note: VALID_AGENT_NOTE,
          },
        ],
        summary_note: VALID_SUMMARY_NOTE,
      }),
      DONE_RESPONSE,
    ]);
    const events: SseEvent[] = [];
    const result = await runAgentLoop({
      runId: 'run-1',
      batchId: 'batch-1',
      instruction: 'Solar naik 20% dan tol naik 15% di semua rute.',
      client,
      executor: fakeExecutor(),
      onEvent: (event) => {
        events.push(event);
      },
    });

    expect(result.status).toBe('COMPLETED');
    expect(result.toolCallsCount).toBe(3);
    expect(result.summaryNoteRejected).toBe(false);
    expect(result.agentNoteRejectedRoutes).toEqual([]);
    expect(result.executiveSummary).toContain(VALID_SUMMARY_NOTE);
    expect(result.parsedCostShocks).toEqual(SHOCKS);
    expect(events.map((e) => e.event)).toEqual([
      'run_started',
      'plan',
      'tool_call',
      'tool_result',
      'tool_call',
      'tool_result',
      'tool_call',
      'tool_result',
      'staging_created',
      'summary',
      'run_completed',
    ]);
    expect(events.every((e) => Object.keys(e).sort().join(',') === 'data,event')).toBe(true);
    expect(events[0]).toMatchObject({
      event: 'run_started',
      data: { run_id: 'run-1', batch_id: 'batch-1' },
    });
    expect(requests).toHaveLength(3);
    expect(requests[0]?.tools.map((t) => t.name)).toEqual([
      'get_route_cost_data',
      'evaluate_route_options',
      'create_staging_rate_proposal',
    ]);
    const assistantAfterFirst = requests[1]?.messages.find((m) => m.role === 'assistant');
    expect(assistantAfterFirst?.role === 'assistant' && assistantAfterFirst.rawContent).toBe(
      rawContent,
    );
  });

  it('menolak tool call sebelum rencana ditulis lalu melanjutkan setelah rencana muncul', async () => {
    let getRouteCalls = 0;
    const executor = fakeExecutor({
      async getRouteCostData() {
        getRouteCalls += 1;
        return { summary: '6 rute ditemukan.', data: [{ route_id: 'RT-01' }] };
      },
    });
    const { client, requests } = fakeClient([
      {
        text: null,
        toolCalls: [{ id: 'c0', name: 'get_route_cost_data', arguments: {} }],
        model: 'fake-model',
      },
      GET_ROUTE_RESPONSE,
      EVALUATE_RESPONSE,
      stagingResponse({
        simulation_id: 'sim-1',
        selections: [
          {
            route_id: 'RT-01',
            selected_option: 'CONTRACT_CAPPED',
            agent_note: VALID_AGENT_NOTE,
          },
        ],
        summary_note: VALID_SUMMARY_NOTE,
      }),
    ]);
    const events: SseEvent[] = [];
    const result = await runAgentLoop({
      runId: 'run-1c',
      batchId: 'batch-1c',
      instruction: 'Solar naik 20% dan tol naik 15% di semua rute.',
      client,
      executor,
      onEvent: (event) => {
        events.push(event);
      },
    });

    expect(result.status, JSON.stringify(result)).toBe('COMPLETED');
    expect(getRouteCalls).toBe(1);
    const planError = requests[1]?.messages.find(
      (message) =>
        message.role === 'tool' && message.content.includes('Rencana kerja belum ditulis'),
    );
    expect(planError).toBeDefined();
    const planIndex = events.findIndex((event) => event.event === 'plan');
    const firstToolCallIndex = events.findIndex((event) => event.event === 'tool_call');
    expect(planIndex).toBeGreaterThanOrEqual(0);
    expect(planIndex).toBeLessThan(firstToolCallIndex);
  });

  it('menutup run langsung setelah staging_created tanpa memanggil model lagi', async () => {
    const requests: LlmGenerateRequest[] = [];
    let call = 0;
    const client: LlmClient = {
      provider: 'fake',
      model: 'fake-model',
      async generate(request) {
        requests.push(request);
        call += 1;
        if (call === 1) return GET_ROUTE_RESPONSE;
        if (call === 2) return EVALUATE_RESPONSE;
        if (call === 3) {
          return stagingResponse({
            simulation_id: 'sim-1',
            selections: [
              {
                route_id: 'RT-01',
                selected_option: 'CONTRACT_CAPPED',
                agent_note: VALID_AGENT_NOTE,
              },
            ],
            summary_note: VALID_SUMMARY_NOTE,
          });
        }
        throw new Error('model tidak boleh dipanggil setelah staging_created');
      },
    };
    const events: SseEvent[] = [];
    const result = await runAgentLoop({
      runId: 'run-1b',
      batchId: 'batch-1b',
      instruction: 'Solar naik 20% dan tol naik 15% di semua rute.',
      client,
      executor: fakeExecutor(),
      onEvent: (event) => {
        events.push(event);
      },
    });

    expect(result.status, JSON.stringify(result)).toBe('COMPLETED');
    expect(requests).toHaveLength(3);
    expect(events.at(-2)?.event).toBe('summary');
    expect(events.at(-1)?.event).toBe('run_completed');
  });

  it('menolak tool di luar tiga tool resmi dan urutan yang salah', async () => {
    let getRouteCalls = 0;
    const executor = fakeExecutor({
      async getRouteCostData() {
        getRouteCalls += 1;
        return { summary: '6 rute ditemukan.', data: [] };
      },
    });
    const { client, requests } = fakeClient([
      {
        text: 'Rencana: ambil data, evaluasi, usulkan.',
        toolCalls: [{ id: 'c1', name: 'resolve_staging_decision', arguments: {} }],
        model: 'fake-model',
      },
      {
        text: null,
        toolCalls: [{ id: 'c2', name: 'get_route_cost_data', arguments: {} }],
        model: 'fake-model',
      },
      {
        text: null,
        toolCalls: [
          {
            id: 'c3',
            name: 'get_route_cost_data',
            arguments: {},
          },
        ],
        model: 'fake-model',
      },
      EVALUATE_RESPONSE,
      stagingResponse({
        simulation_id: 'sim-1',
        selections: [
          {
            route_id: 'RT-01',
            selected_option: 'FULL_RECOVERY',
            agent_note: VALID_AGENT_NOTE,
          },
        ],
        summary_note: VALID_SUMMARY_NOTE,
      }),
      DONE_RESPONSE,
    ]);

    const result = await runAgentLoop({
      runId: 'run-2',
      batchId: 'batch-2',
      instruction: 'Solar naik 20%.',
      client,
      executor,
      onEvent: () => {},
    });
    expect(result.status, JSON.stringify(result)).toBe('COMPLETED');
    expect(result.toolCallsCount).toBe(3);
    const toolMessages = requests[1]?.messages.filter((m) => m.role === 'tool') ?? [];
    expect(toolMessages[0]?.content).toContain('tidak dideklarasikan');
    expect(getRouteCalls).toBe(1);
  });

  it('mengembalikan AgentToolError ke model dan melanjutkan bila argumen benar', async () => {
    let attempts = 0;
    const executor = fakeExecutor({
      async getRouteCostData() {
        attempts += 1;
        if (attempts === 1) throw new AgentToolError('Tidak ada rute yang cocok.');
        return { summary: '6 rute ditemukan.', data: [] };
      },
    });
    const { client, requests } = fakeClient([
      GET_ROUTE_RESPONSE,
      {
        text: null,
        toolCalls: [{ id: 'c2', name: 'get_route_cost_data', arguments: {} }],
        model: 'fake-model',
      },
      EVALUATE_RESPONSE,
      stagingResponse({
        simulation_id: 'sim-1',
        selections: [
          {
            route_id: 'RT-01',
            selected_option: 'FULL_RECOVERY',
            agent_note: VALID_AGENT_NOTE,
          },
        ],
        summary_note: VALID_SUMMARY_NOTE,
      }),
      DONE_RESPONSE,
    ]);
    const result = await runAgentLoop({
      runId: 'run-2b',
      batchId: 'batch-2b',
      instruction: 'Solar naik 20%.',
      client,
      executor,
      onEvent: () => {},
    });
    expect(result.status).toBe('COMPLETED');
    const toolError = requests[1]?.messages.find(
      (m) => m.role === 'tool' && m.content.includes('Tidak ada rute yang cocok'),
    );
    expect(toolError).toBeDefined();
  });

  it('mengganti agent_note dengan kalimat netral setelah gagal dua kali', async () => {
    const received: string[] = [];
    const events: SseEvent[] = [];
    const executor = fakeExecutor({
      async createStagingRateProposal(args) {
        received.push(args.selections[0]?.agent_note ?? '');
        return {
          summary: 'ok',
          data: {},
          simulationId: args.simulation_id,
          lowRiskCount: 1,
          highRiskCount: 0,
        };
      },
    });
    const badArgs = {
      simulation_id: 'sim-1',
      selections: [
        {
          route_id: 'RT-01',
          selected_option: 'CONTRACT_CAPPED',
          agent_note: BAD_NOTE_WITH_WORD,
        },
      ],
      summary_note: VALID_SUMMARY_NOTE,
    };
    const { client, requests } = fakeClient([
      GET_ROUTE_RESPONSE,
      EVALUATE_RESPONSE,
      stagingResponse(badArgs, 'c3'),
      stagingResponse(badArgs, 'c4'),
      DONE_RESPONSE,
    ]);

    const result = await runAgentLoop({
      runId: 'run-3',
      batchId: 'batch-3',
      instruction: 'Solar naik 20%.',
      client,
      executor,
      onEvent: (event) => {
        events.push(event);
      },
    });

    expect(result.status).toBe('COMPLETED');
    expect(result.agentNoteRejectedRoutes).toEqual(['RT-01']);
    expect(received).toEqual([NEUTRAL_AGENT_NOTE]);
    const firstError = requests[3]?.messages.find(
      (m) => m.role === 'tool' && m.content.includes('Validasi teks gagal'),
    );
    expect(firstError?.content).toContain('Validasi teks gagal');
    const stagingToolCalls = events.filter(
      (event) =>
        event.event === 'tool_call' &&
        event.data.tool_name === 'create_staging_rate_proposal',
    );
    expect(stagingToolCalls).toHaveLength(2);
    for (const event of stagingToolCalls) {
      expect(JSON.stringify(event)).not.toContain(BAD_NOTE_WITH_WORD);
      expect(JSON.stringify(event)).toContain('[ditolak validator]');
    }
  });

  it('membuang summary_note setelah gagal dua kali dan mencatat trace summary_note_rejected', async () => {
    const contexts: Array<{ summaryNoteRejected: boolean }> = [];
    const executor = fakeExecutor({
      async createStagingRateProposal(args, context) {
        contexts.push(context);
        return {
          summary: 'ok',
          data: {},
          simulationId: args.simulation_id,
          lowRiskCount: 1,
          highRiskCount: 0,
        };
      },
    });
    const badArgs = {
      simulation_id: 'sim-1',
      selections: [
        {
          route_id: 'RT-01',
          selected_option: 'FULL_RECOVERY',
          agent_note: VALID_AGENT_NOTE,
        },
      ],
      summary_note: BAD_SUMMARY_WITH_WORD,
    };
    const { client } = fakeClient([
      GET_ROUTE_RESPONSE,
      EVALUATE_RESPONSE,
      stagingResponse(badArgs, 'c3'),
      stagingResponse(badArgs, 'c4'),
      DONE_RESPONSE,
    ]);
    const traceEvents: AgentTraceEvent[] = [];
    const events: SseEvent[] = [];
    const result = await runAgentLoop({
      runId: 'run-3b',
      batchId: 'batch-3b',
      instruction: 'Solar naik 20%.',
      client,
      executor,
      onEvent: (event) => {
        events.push(event);
      },
      onTraceEvent: (event) => {
        traceEvents.push(event);
      },
    });

    expect(result.status).toBe('COMPLETED');
    expect(result.summaryNoteRejected).toBe(true);
    expect(contexts[0]?.summaryNoteRejected).toBe(true);
    expect(result.executiveSummary).not.toContain(BAD_SUMMARY_WITH_WORD);
    expect(result.executiveSummary).toContain('Sentinel menyiapkan usulan');
    expect(traceEvents.map((e) => e.event)).toContain('summary_note_rejected');
    expect(
      traceEvents.find((e) => e.event === 'summary_note_rejected')?.data,
    ).toMatchObject({ message: expect.any(String) });
    const stagingToolCalls = events.filter(
      (event) =>
        event.event === 'tool_call' &&
        event.data.tool_name === 'create_staging_rate_proposal',
    );
    expect(stagingToolCalls).toHaveLength(2);
    for (const event of stagingToolCalls) {
      expect(JSON.stringify(event)).not.toContain(BAD_SUMMARY_WITH_WORD);
      expect(JSON.stringify(event)).toContain('[ditolak validator]');
    }
  });


  it('menangani catatan terlalu pendek dengan retry lalu kalimat netral/dibuang', async () => {
    const received: Array<{ note: string; summary: string; summaryRejected: boolean }> = [];
    const executor = fakeExecutor({
      async createStagingRateProposal(args, context) {
        received.push({
          note: args.selections[0]?.agent_note ?? '',
          summary: args.summary_note,
          summaryRejected: context.summaryNoteRejected,
        });
        return {
          summary: 'ok',
          data: {},
          simulationId: args.simulation_id,
          lowRiskCount: 1,
          highRiskCount: 0,
        };
      },
    });
    const shortArgs = {
      simulation_id: 'sim-1',
      selections: [
        {
          route_id: 'RT-01',
          selected_option: 'CONTRACT_CAPPED',
          agent_note: 'terlalu pendek',
        },
      ],
      summary_note: 'terlalu pendek',
    };
    const { client, requests } = fakeClient([
      GET_ROUTE_RESPONSE,
      EVALUATE_RESPONSE,
      stagingResponse(shortArgs, 'c3'),
      stagingResponse(shortArgs, 'c4'),
      DONE_RESPONSE,
    ]);
    const traceEvents: AgentTraceEvent[] = [];
    const result = await runAgentLoop({
      runId: 'run-3c',
      batchId: 'batch-3c',
      instruction: 'Solar naik 20%.',
      client,
      executor,
      onEvent: () => {},
      onTraceEvent: (event) => {
        traceEvents.push(event);
      },
    });

    expect(result.status).toBe('COMPLETED');
    expect(result.agentNoteRejectedRoutes).toEqual(['RT-01']);
    expect(result.summaryNoteRejected).toBe(true);
    expect(received).toHaveLength(1);
    expect(received[0]?.note).toBe(NEUTRAL_AGENT_NOTE);
    expect(received[0]?.summaryRejected).toBe(true);
    expect(received[0]?.summary).not.toBe('terlalu pendek');
    expect(traceEvents.map((e) => e.event)).toContain('summary_note_rejected');
    const firstError = requests[3]?.messages.find(
      (m) => m.role === 'tool' && m.content.includes('Validasi teks gagal'),
    );
    expect(firstError?.content).toContain('minimal');
  });
  it('mengembalikan INSTRUCTION_MISSING_SHOCK bila rencana tidak diikuti tool', async () => {
    const { client } = fakeClient([
      { text: 'Saya butuh besaran kenaikan biaya.', toolCalls: [], model: 'fake-model' },
      { text: 'Besaran kenaikan belum disebutkan.', toolCalls: [], model: 'fake-model' },
    ]);
    const result = await runAgentLoop({
      runId: 'run-4',
      batchId: 'batch-4',
      instruction: 'Tolong sesuaikan tarif.',
      client,
      executor: fakeExecutor(),
      onEvent: () => {},
    });
    expect(result.status).toBe('FAILED');
    expect(result.errorCode).toBe('INSTRUCTION_MISSING_SHOCK');
  });

  it('memberi satu pengingat bila model hanya menulis narasi setelah ambil data rute', async () => {
    const { client, requests } = fakeClient([
      GET_ROUTE_RESPONSE,
      { text: 'Data rute sudah saya baca.', toolCalls: [], model: 'fake-model' },
      EVALUATE_RESPONSE,
      stagingResponse({
        simulation_id: 'sim-1',
        selections: [
          {
            route_id: 'RT-01',
            selected_option: 'CONTRACT_CAPPED',
            agent_note: VALID_AGENT_NOTE,
          },
        ],
        summary_note: VALID_SUMMARY_NOTE,
      }),
    ]);
    const result = await runAgentLoop({
      runId: 'run-4b',
      batchId: 'batch-4b',
      instruction: 'Solar naik 20% dan tol naik 15% di semua rute.',
      client,
      executor: fakeExecutor(),
      onEvent: () => {},
    });

    expect(result.status, JSON.stringify(result)).toBe('COMPLETED');
    expect(result.parsedCostShocks).toEqual(SHOCKS);
    expect(requests).toHaveLength(4);
    const nudges = requests[0]?.messages.filter(
      (message) =>
        message.role === 'user' && message.content.includes('evaluate_route_options'),
    );
    expect(nudges).toHaveLength(1);
  });

  it('gagal INSTRUCTION_MISSING_SHOCK bila tetap tanpa evaluate setelah pengingat', async () => {
    const { client, requests } = fakeClient([
      GET_ROUTE_RESPONSE,
      { text: 'Data rute sudah saya baca.', toolCalls: [], model: 'fake-model' },
      { text: 'Saya belum menyebut besaran biaya.', toolCalls: [], model: 'fake-model' },
    ]);
    const result = await runAgentLoop({
      runId: 'run-4c',
      batchId: 'batch-4c',
      instruction: 'Solar naik 20% dan tol naik 15% di semua rute.',
      client,
      executor: fakeExecutor(),
      onEvent: () => {},
    });

    expect(result.status).toBe('FAILED');
    expect(result.errorCode).toBe('INSTRUCTION_MISSING_SHOCK');
    expect(requests).toHaveLength(3);
  });

  it('menolak evaluate_route_options dengan semua cost_shocks nol', async () => {
    let evaluateCalls = 0;
    const executor = fakeExecutor({
      async evaluateRouteOptions() {
        evaluateCalls += 1;
        throw new Error('evaluate tidak boleh dipanggil');
      },
    });
    const { client } = fakeClient([
      GET_ROUTE_RESPONSE,
      {
        text: null,
        toolCalls: [
          {
            id: 'c2',
            name: 'evaluate_route_options',
            arguments: {
              cost_shocks: {
                fuel_pct: 0,
                toll_pct: 0,
                driver_maintenance_pct: 0,
                other_pct: 0,
              },
            },
          },
        ],
        model: 'fake-model',
      },
    ]);
    const events: SseEvent[] = [];
    const result = await runAgentLoop({
      runId: 'run-4d',
      batchId: 'batch-4d',
      instruction: 'Solar naik 20% dan tol naik 15% di semua rute.',
      client,
      executor,
      onEvent: (event) => {
        events.push(event);
      },
    });

    expect(result.status).toBe('FAILED');
    expect(result.errorCode).toBe('INSTRUCTION_MISSING_SHOCK');
    expect(evaluateCalls).toBe(0);
    expect(events.at(-1)).toMatchObject({
      event: 'run_failed',
      data: { error_code: 'INSTRUCTION_MISSING_SHOCK' },
    });
  });

  it('berhenti setelah maksimal 6 putaran', async () => {
    const { client, requests } = fakeClient(
      Array.from({ length: 10 }, (_, i) => ({
        text: null,
        toolCalls: [
          {
            id: `bad-${i}`,
            name: 'get_route_cost_data',
            arguments: { route_filter: 123 },
          },
        ],
        model: 'fake-model',
      })),
    );
    const result = await runAgentLoop({
      runId: 'run-5',
      batchId: 'batch-5',
      instruction: 'Solar naik 20%.',
      client,
      executor: fakeExecutor(),
      onEvent: () => {},
    });
    expect(result.status).toBe('FAILED');
    expect(result.errorCode).toBe('AGENT_UNAVAILABLE');
    expect(requests).toHaveLength(AGENT_MAX_ROUNDS);
  });

  it('menghentikan run dengan AGENT_TIMEOUT saat executor melewati batas waktu total', async () => {
    const { client } = fakeClient([GET_ROUTE_RESPONSE]);
    const executor = fakeExecutor({
      getRouteCostData() {
        return new Promise(() => {});
      },
    });
    const result = await runAgentLoop({
      runId: 'run-6b',
      batchId: 'batch-6b',
      instruction: 'Solar naik 20%.',
      client,
      executor,
      onEvent: () => {},
      timeoutMs: 25,
    });
    expect(result.status).toBe('FAILED');
    expect(result.errorCode).toBe('AGENT_TIMEOUT');
  });

  it('menghentikan run dengan AGENT_TIMEOUT saat batas waktu terlampaui', async () => {
    const client: LlmClient = {
      provider: 'fake',
      model: 'fake-model',
      generate() {
        return new Promise<LlmGenerateResult>(() => {});
      },
    };
    const result = await runAgentLoop({
      runId: 'run-6',
      batchId: 'batch-6',
      instruction: 'Solar naik 20%.',
      client,
      executor: fakeExecutor(),
      onEvent: () => {},
      timeoutMs: 25,
    });
    expect(result.status).toBe('FAILED');
    expect(result.errorCode).toBe('AGENT_TIMEOUT');
  });
});
