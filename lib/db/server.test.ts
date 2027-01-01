import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SseEvent } from '../schemas';

type GlobalWithClient = typeof globalThis & {
  __tariffMarginSentinelSupabaseAdmin?: unknown;
};

const g = globalThis as GlobalWithClient;
const originalEnv = { ...process.env };

async function loadModule() {
  return import('./server');
}

function fakeJwt(payload: Record<string, unknown>): string {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.signature`;
}

function makeFakeClient(initialTrace: SseEvent[] = []) {
  let trace = [...initialTrace];
  const updates: Record<string, unknown>[] = [];
  let lastUpdate: Record<string, unknown> = {};

  const client = {
    from(table: string) {
      if (table !== 'agent_runs') throw new Error(`table tidak terduga: ${table}`);
      return {
        select() {
          return {
            eq() {
              return {
                async maybeSingle() {
                  // Simulasi latensi DB agar race read-modify-write terlihat
                  // bila antrian tidak bekerja.
                  await new Promise((r) => setTimeout(r, 5));
                  return { data: { trace: [...trace] }, error: null };
                },
                async order() {
                  return { data: [], error: null };
                },
              };
            },
          };
        },
        update(patch: Record<string, unknown>) {
          lastUpdate = patch;
          return {
            eq() {
              return {
                select() {
                  return {
                    async maybeSingle() {
                      await new Promise((r) => setTimeout(r, 5));
                      if (Array.isArray(patch.trace)) trace = patch.trace as SseEvent[];
                      updates.push(patch);
                      return { data: { run_id: 'run-1' }, error: null };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };

  return { client, updates, getTrace: () => trace, getLastUpdate: () => lastUpdate };
}

beforeEach(() => {
  delete g.__tariffMarginSentinelSupabaseAdmin;
  process.env = { ...originalEnv };
});

afterEach(() => {
  delete g.__tariffMarginSentinelSupabaseAdmin;
  process.env = { ...originalEnv };
  vi.restoreAllMocks();
});

describe('normalizeSupabaseUrl', () => {
  it('membuang akhiran /rest/v1 dan slash penutup', async () => {
    const { normalizeSupabaseUrl } = await loadModule();
    expect(normalizeSupabaseUrl('https://abc.supabase.co/rest/v1/')).toBe(
      'https://abc.supabase.co',
    );
    expect(normalizeSupabaseUrl('https://abc.supabase.co/rest/v1')).toBe(
      'https://abc.supabase.co',
    );
    expect(normalizeSupabaseUrl('https://abc.supabase.co/')).toBe(
      'https://abc.supabase.co',
    );
  });

  it('menolak URL tidak valid atau non-http(s)', async () => {
    const { normalizeSupabaseUrl } = await loadModule();
    expect(() => normalizeSupabaseUrl('bukan-url')).toThrow(/SUPABASE_URL tidak valid/);
    expect(() => normalizeSupabaseUrl('ftp://abc.supabase.co')).toThrow(
      /protokol harus http atau https/,
    );
  });
});

describe('validasi env & singleton', () => {
  it('melempar pesan eksplisit bila SUPABASE_URL kosong', async () => {
    process.env.SUPABASE_URL = '';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'dummy-key';
    const { getSupabaseAdmin } = await loadModule();
    expect(() => getSupabaseAdmin()).toThrow(/SUPABASE_URL belum diisi/);
  });

  it('melempar pesan eksplisit bila SUPABASE_SERVICE_ROLE_KEY kosong', async () => {
    process.env.SUPABASE_URL = 'https://abc.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = '   ';
    const { getSupabaseAdmin } = await loadModule();
    expect(() => getSupabaseAdmin()).toThrow(/SUPABASE_SERVICE_ROLE_KEY belum diisi/);
  });

  it('memakai ulang singleton yang sama', async () => {
    process.env.SUPABASE_URL = 'https://abc.supabase.co/rest/v1/';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'dummy-key';
    const { getSupabaseAdmin, supabaseAdmin } = await loadModule();
    const first = getSupabaseAdmin();
    expect(getSupabaseAdmin()).toBe(first);
    expect(supabaseAdmin.from).toBeTypeOf('function');
  });

  it('menolak publishable key sebagai SUPABASE_SERVICE_ROLE_KEY', async () => {
    process.env.SUPABASE_URL = 'https://abc.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_publishable_contoh';
    const { getSupabaseAdmin } = await loadModule();
    expect(() => getSupabaseAdmin()).toThrow(/publishable\/anon key/);
  });

  it('menolak legacy anon JWT sebagai SUPABASE_SERVICE_ROLE_KEY', async () => {
    process.env.SUPABASE_URL = 'https://abc.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = fakeJwt({ role: 'anon' });
    const { getSupabaseAdmin } = await loadModule();
    expect(() => getSupabaseAdmin()).toThrow(/publishable\/anon key/);
  });
});

describe('appendAgentRunTrace', () => {
  it('menyerialkan read-modify-write per run sehingga tidak ada event hilang', async () => {
    const fake = makeFakeClient();
    g.__tariffMarginSentinelSupabaseAdmin = fake.client;
    const { appendAgentRunTrace } = await loadModule();

    const first: SseEvent = {
      event: 'plan',
      data: { text: 'langkah pertama' },
    };
    const second: SseEvent = {
      event: 'run_completed',
      data: { run_id: 'run-1', duration_ms: 10 },
    };

    // Sengaja dipanggil tanpa await berurutan (seperti loop cepat).
    await Promise.all([
      appendAgentRunTrace('run-1', first),
      appendAgentRunTrace('run-1', second, { status: 'COMPLETED', durationMs: 10 }),
    ]);

    expect(fake.getTrace()).toEqual([first, second]);
    expect(fake.getLastUpdate()).toMatchObject({
      status: 'COMPLETED',
      duration_ms: 10,
    });
    expect(fake.getLastUpdate().finished_at).toEqual(expect.any(String));
  });

  it('menerima event trace-only summary_note_rejected dengan amplop { event, data }', async () => {
    const fake = makeFakeClient();
    g.__tariffMarginSentinelSupabaseAdmin = fake.client;
    const { appendAgentRunTrace } = await loadModule();

    const entry: SseEvent = {
      event: 'summary_note_rejected',
      data: { message: 'catatan ringkasan ditolak' },
    };
    await appendAgentRunTrace('run-1', entry);

    expect(fake.getTrace()).toEqual([entry]);
  });

  it('menolak menimpa trace yang bukan array', async () => {
    const brokenClient = {
      from() {
        return {
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    return { data: { trace: { bukan: 'array' } }, error: null };
                  },
                };
              },
            };
          },
        };
      },
    };
    g.__tariffMarginSentinelSupabaseAdmin = brokenClient;
    const { appendAgentRunTrace } = await loadModule();

    await expect(
      appendAgentRunTrace('run-1', {
        event: 'plan',
        data: { text: 'x' },
      }),
    ).rejects.toThrow(/bukan array JSONB/);
  });
});

describe('finishAgentRun', () => {
  it('memperbarui status akhir dan kolom ringkasan tanpa menambah trace', async () => {
    const fake = makeFakeClient();
    g.__tariffMarginSentinelSupabaseAdmin = fake.client;
    const { finishAgentRun } = await loadModule();

    await finishAgentRun('run-1', {
      status: 'COMPLETED',
      durationMs: 42,
      executiveSummary: 'ringkasan akhir',
      simulationId: 'sim-1',
      toolCallsCount: 3,
    });

    expect(fake.updates).toHaveLength(1);
    expect(fake.getLastUpdate()).toMatchObject({
      status: 'COMPLETED',
      duration_ms: 42,
      executive_summary: 'ringkasan akhir',
      simulation_id: 'sim-1',
      tool_calls_count: 3,
    });
    expect(fake.getLastUpdate().finished_at).toEqual(expect.any(String));
  });
});

describe('lock simulasi', () => {
  it('menandai run RUNNING yang lebih dari 90 detik sebagai kedaluwarsa', async () => {
    const { isRunLockExpired, RUN_LOCK_STALE_MS } = await loadModule();
    const now = Date.parse('2026-12-29T10:00:00.000Z');
    expect(isRunLockExpired(new Date(now - 10_000).toISOString(), now)).toBe(false);
    expect(isRunLockExpired(new Date(now - RUN_LOCK_STALE_MS).toISOString(), now)).toBe(true);
    expect(isRunLockExpired('bukan-tanggal', now)).toBe(true);
  });
});
