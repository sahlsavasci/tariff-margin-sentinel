import { describe, expect, it } from 'vitest';

import type { SseEvent } from '../schemas';
import {
  runAgentLoop,
  type AgentToolExecutor,
  type EvaluateRouteOptionsResult,
  type CreateStagingRateProposalResult,
} from './loop';
import type { LlmClient, LlmGenerateRequest, LlmGenerateResult } from './llm/types';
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

describe('runAgentLoop', () => {
  it('menjalankan urutan tiga tool dan menghasilkan ringkasan akhir', async () => {
    const { client, requests } = fakeClient([
      {
        text: 'Rencana: ambil data, evaluasi, usulkan.',
        toolCalls: [
          { id: 'c1', name: 'get_route_cost_data', arguments: { route_filter: 'FTL' } },
        ],
        model: 'fake-model',
      },
      {
        text: null,
        toolCalls: [
          {
            id: 'c2',
            name: 'evaluate_route_options',
            arguments: {
              cost_shocks: {
                fuel_pct: 20,
                toll_pct: 15,
                driver_maintenance_pct: 0,
                other_pct: 0,
              },
            },
          },
        ],
        model: 'fake-model',
      },
      {
        text: null,
        toolCalls: [
          {
            id: 'c3',
            name: 'create_staging_rate_proposal',
            arguments: {
              simulation_id: 'sim-1',
              selections: [
                {
                  route_id: 'RT-01',
                  selected_option: 'CONTRACT_CAPPED',
                  agent_note: VALID_AGENT_NOTE,
                },
              ],
              summary_note: VALID_SUMMARY_NOTE,
            },
          },
        ],
        model: 'fake-model',
      },
      {
        text: 'Selesai, menunggu keputusan manusia.',
        toolCalls: [],
        model: 'fake-model',
      },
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
    expect(result.parsedCostShocks).toEqual({
      fuel_pct: 20,
      toll_pct: 15,
      driver_maintenance_pct: 0,
      other_pct: 0,
    });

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
    expect(requests).toHaveLength(4);
    expect(requests[0]?.tools.map((t) => t.name)).toEqual([
      'get_route_cost_data',
      'evaluate_route_options',
      'create_staging_rate_proposal',
    ]);
  });

  it('menolak tool di luar tiga tool resmi', async () => {
    let getRouteCalls = 0;
    const executor = fakeExecutor({
      async getRouteCostData() {
        getRouteCalls += 1;
        return { summary: '6 rute ditemukan.', data: [] };
      },
    });
    const { client, requests } = fakeClient([
      {
        text: null,
        toolCalls: [{ id: 'c1', name: 'resolve_staging_decision', arguments: {} }],
        model: 'fake-model',
      },
      {
        text: null,
        toolCalls: [
          { id: 'c2', name: 'get_route_cost_data', arguments: {} },
        ],
        model: 'fake-model',
      },
      {
        text: null,
        toolCalls: [
          {
            id: 'c3',
            name: 'evaluate_route_options',
            arguments: {
              cost_shocks: {
                fuel_pct: 20,
                toll_pct: 15,
                driver_maintenance_pct: 0,
                other_pct: 0,
              },
            },
          },
        ],
        model: 'fake-model',
      },
      {
        text: null,
        toolCalls: [
          {
            id: 'c4',
            name: 'create_staging_rate_proposal',
            arguments: {
              simulation_id: 'sim-1',
              selections: [
                {
                  route_id: 'RT-01',
                  selected_option: 'FULL_RECOVERY',
                  agent_note: VALID_AGENT_NOTE,
                },
              ],
              summary_note: VALID_SUMMARY_NOTE,
            },
          },
        ],
        model: 'fake-model',
      },
      {
        text: 'Selesai.',
        toolCalls: [],
        model: 'fake-model',
      },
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

  it('mengganti agent_note dengan kalimat netral setelah gagal dua kali', async () => {
    const received: string[] = [];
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
          agent_note: 'Naikkan tarif sebesar 5% untuk klien ini.',
        },
      ],
      summary_note: VALID_SUMMARY_NOTE,
    };
    const { client, requests } = fakeClient([
      {
        text: null,
        toolCalls: [{ id: 'c1', name: 'get_route_cost_data', arguments: {} }],
        model: 'fake-model',
      },
      {
        text: null,
        toolCalls: [
          {
            id: 'c2',
            name: 'evaluate_route_options',
            arguments: {
              cost_shocks: {
                fuel_pct: 20,
                toll_pct: 15,
                driver_maintenance_pct: 0,
                other_pct: 0,
              },
            },
          },
        ],
        model: 'fake-model',
      },
      {
        text: null,
        toolCalls: [
          { id: 'c3', name: 'create_staging_rate_proposal', arguments: badArgs },
        ],
        model: 'fake-model',
      },
      {
        text: null,
        toolCalls: [
          { id: 'c4', name: 'create_staging_rate_proposal', arguments: badArgs },
        ],
        model: 'fake-model',
      },
      { text: 'Selesai.', toolCalls: [], model: 'fake-model' },
    ]);

    const result = await runAgentLoop({
      runId: 'run-3',
      batchId: 'batch-3',
      instruction: 'Solar naik 20%.',
      client,
      executor,
      onEvent: () => {},
    });

    expect(result.status).toBe('COMPLETED');
    expect(result.agentNoteRejectedRoutes).toEqual(['RT-01']);
    expect(received).toEqual([NEUTRAL_AGENT_NOTE]);
    const firstError = requests[3]?.messages.find(
      (m) => m.role === 'tool' && m.content.includes('Validasi teks gagal'),
    );
    expect(firstError?.content).toContain('Validasi teks gagal');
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
});
