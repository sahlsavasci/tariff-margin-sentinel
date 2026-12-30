import { describe, expect, it } from 'vitest';

import type { PublicAgentRunRow } from '@/lib/db/server';

import { serializeLatestRun } from './route';

function row(overrides: Partial<PublicAgentRunRow> = {}): PublicAgentRunRow {
  return {
    run_id: 'run-1',
    batch_id: 'BATCH-20261229-100000',
    simulation_id: 'sim-1',
    manager_instruction: 'Solar naik 20% dan tol naik 15% di semua rute.',
    parsed_cost_shocks: {
      fuel_pct: 20,
      toll_pct: 15,
      driver_maintenance_pct: 0,
      other_pct: 0,
    },
    route_filter: null,
    agent_mode: 'AGENT',
    status: 'RUNNING',
    trace: [],
    executive_summary: null,
    error_code: null,
    model_name: 'gemini-3.6-flash',
    tool_calls_count: 0,
    duration_ms: null,
    started_at: '2026-12-29T03:00:00.000Z',
    finished_at: null,
    ...overrides,
  };
}

describe('serializeLatestRun', () => {
  it('mengubah trace datar menjadi envelope { event, data } tanpa ip_hash', () => {
    const result = serializeLatestRun(
      row({
        trace: [
          { event: 'run_started', run_id: 'run-1', batch_id: 'BATCH-20261229-100000' },
          { event: 'plan', text: 'Ambil data lalu evaluasi.' },
          {
            event: 'summary_note_rejected',
            message: 'summary_note gagal validasi dua kali dan dibuang.',
          },
        ] as PublicAgentRunRow['trace'],
      }),
    );

    expect(result.trace).toEqual([
      {
        event: 'run_started',
        data: { run_id: 'run-1', batch_id: 'BATCH-20261229-100000' },
      },
      { event: 'plan', data: { text: 'Ambil data lalu evaluasi.' } },
      {
        event: 'summary_note_rejected',
        data: { message: 'summary_note gagal validasi dua kali dan dibuang.' },
      },
    ]);
    expect(result).not.toHaveProperty('ip_hash');
    expect(Object.keys(result)).not.toContain('ip_hash');
    expect(result.status).toBe('RUNNING');
  });

  it('mempertahankan trace yang sudah berbentuk envelope dan aman untuk non-array', () => {
    const wrapped = serializeLatestRun(
      row({
        trace: [{ event: 'plan', data: { text: 'sudah envelope' } }] as unknown as PublicAgentRunRow['trace'],
      }),
    );
    expect(wrapped.trace).toEqual([{ event: 'plan', data: { text: 'sudah envelope' } }]);

    const broken = serializeLatestRun(
      row({ trace: { bukan: 'array' } as unknown as PublicAgentRunRow['trace'] }),
    );
    expect(broken.trace).toEqual([]);
  });
});
