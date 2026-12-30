/** Tes `POST /api/staging/[stagingId]/decide` (PRD 9.5; AC-04, 05, 07, 15). */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
const limiter = vi.hoisted(() => ({ check: vi.fn() }));

vi.mock('@/lib/db/server', () => ({ supabaseAdmin: db }));
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimits: limiter.check,
  getIpHash: () => 'hash-uji',
  RATE_LIMITS: { staging: [{ limit: 60, windowSeconds: 600 }] },
}));

import { POST } from './route';

const ID = '5d0e8f2a-3c71-4b9e-8a52-0c6f1e9b7001';
const MAKER = 'Pricing Manager (Demo User)';
const NOTES = 'Akan dibahas dengan klien sebagai addendum BBM.';

type Reply = { data: unknown; error: { message: string } | null };
let tables: Record<string, Reply>;

function call(body: unknown, id = ID): Promise<Response> {
  return POST(
    new Request(`http://localhost/api/staging/${id}/decide`, {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ stagingId: id }) },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  limiter.check.mockResolvedValue({ allowed: true });
  tables = {
    rate_staging: {
      data: {
        route_id: 'RT-01',
        risk_level: 'HIGH_RISK',
        old_rate: 4_500_000,
        proposed_rate: 4_725_000,
        projected_cost_per_trip: 3_617_500,
        baseline_monthly_trips: 40,
        stressed_monthly_gross_profit: 35_300_000,
      },
      error: null,
    },
    routes: {
      // NUMERIC bisa datang sebagai string.
      data: { max_rate_increase_bp: 500, min_margin_bp: 2500, price_elasticity: '-0.80' },
      error: null,
    },
    audit_logs: { data: { log_id: 'log-1', decided_at: '2026-12-30T09:00:00Z' }, error: null },
  };
  db.from.mockImplementation((table: string) => {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => tables[table],
    };
    return query;
  });
  db.rpc.mockImplementation(async (_name: string, args: { p_action: string }) => ({
    data: { result: 'OK', status: args.p_action },
    error: null,
  }));
});

describe('keputusan yang sah', () => {
  it('ADJUSTED: metrik dihitung ulang dan dikirim ke RPC (AC-05, A.4)', async () => {
    const response = await call({
      action: 'ADJUSTED',
      adjusted_rate: 4_770_000,
      decision_maker: MAKER,
      decision_notes: NOTES,
    });
    expect(response.status).toBe(200);
    const reasons = [
      'EXCEEDS_CONTRACT_CAP',
      'RATE_CHANGE_EXCEEDS_5_PCT',
      'BELOW_MIN_MARGIN_TARGET',
      'PROFIT_WORSE_THAN_NO_ACTION',
    ];
    expect(await response.json()).toEqual({
      staging_id: ID,
      route_id: 'RT-01',
      status: 'ADJUSTED',
      old_rate: 4_500_000,
      final_rate: 4_770_000,
      final_margin_pct: 24.16,
      final_projected_trips: 26.656,
      final_monthly_gross_profit: 30_721_040,
      final_risk_reasons: reasons,
      audit_log_id: 'log-1',
      decided_at: '2026-12-30T09:00:00Z',
    });
    expect(db.rpc).toHaveBeenCalledExactlyOnceWith('resolve_staging_decision', {
      p_staging_id: ID,
      p_action: 'ADJUSTED',
      p_final_metrics: {
        final_rate: 4_770_000,
        final_margin_bp: 2416,
        final_projected_trips: 26.656,
        final_monthly_gross_profit: 30_721_040,
        final_risk_reasons: reasons,
      },
      p_decision_maker: MAKER,
      p_notes: NOTES,
    });
  });

  it('APPROVED memakai tarif usulan, REJECTED memakai tarif lama (AC-07)', async () => {
    const body = { decision_maker: MAKER, decision_notes: NOTES };
    const approved = await (await call({ ...body, action: 'APPROVED' })).json();
    expect(approved).toMatchObject({ status: 'APPROVED', final_rate: 4_725_000 });
    const rejected = await (await call({ ...body, action: 'REJECTED' })).json();
    expect(rejected).toMatchObject({ status: 'REJECTED', final_rate: 4_500_000 });
  });

  it('LOW_RISK boleh disetujui tanpa catatan', async () => {
    tables.rate_staging.data = { ...(tables.rate_staging.data as object), risk_level: 'LOW_RISK' };
    const response = await call({ action: 'APPROVED', decision_maker: MAKER, decision_notes: '' });
    expect(response.status).toBe(200);
    expect(db.rpc.mock.calls[0][1]).toMatchObject({ p_notes: null });
  });

  it('tetap 200 bila audit gagal dibaca setelah keputusan tersimpan', async () => {
    tables.audit_logs = { data: null, error: { message: 'timeout' } };
    const response = await call({
      action: 'APPROVED',
      decision_maker: MAKER,
      decision_notes: NOTES,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ audit_log_id: null, decided_at: null });
  });
});

describe('validasi 400', () => {
  const ok = { action: 'ADJUSTED', adjusted_rate: 4_770_000, decision_maker: MAKER, decision_notes: NOTES };
  it.each([
    ['bukan JSON', '{'],
    ['HIGH_RISK tanpa catatan (AC-04)', { action: 'APPROVED', decision_maker: MAKER }],
    ['REJECTED tanpa catatan', { action: 'REJECTED', decision_maker: MAKER }],
    ['catatan hanya spasi', { ...ok, decision_notes: '            ' }],
    ['nama hanya spasi', { ...ok, decision_maker: '     ' }],
    ['ADJUSTED tanpa tarif', { ...ok, adjusted_rate: undefined }],
    ['bukan kelipatan 1.000', { ...ok, adjusted_rate: 4_770_500 }],
    ['di bawah biaya', { ...ok, adjusted_rate: 3_617_000 }],
    ['di atas 115%', { ...ok, adjusted_rate: 5_176_000 }],
  ])('%s', async (_name, body) => {
    const response = await call(body);
    expect(response.status).toBe(400);
    expect((await response.json()).error_code).toBe('VALIDATION_ERROR');
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it('id bukan UUID atau tidak ditemukan', async () => {
    expect((await call(ok, 'bukan-uuid')).status).toBe(400);
    tables.rate_staging = { data: null, error: null };
    expect((await call(ok)).status).toBe(400);
    expect(db.rpc).not.toHaveBeenCalled();
  });
});

describe('409, 429, dan galat database', () => {
  const body = { action: 'APPROVED', decision_maker: MAKER, decision_notes: NOTES };

  it.each([
    ['STALE', 'SUPERSEDED'],
    ['NOT_PENDING', 'APPROVED'],
  ])('%s menjadi 409 (AC-15)', async (result, status) => {
    db.rpc.mockResolvedValue({ data: { result, status }, error: null });
    const response = await call(body);
    expect(response.status).toBe(409);
    expect((await response.json()).error_code).toBe(result);
  });

  it('rate limit menjadi 429 dengan Retry-After, tanpa menyentuh staging', async () => {
    limiter.check.mockResolvedValue({ allowed: false, retryAfterSeconds: 120 });
    const response = await call(body);
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('120');
    expect(await response.json()).toEqual({ error_code: 'RATE_LIMITED', retry_after_seconds: 120 });
    expect(db.from).not.toHaveBeenCalled();
  });

  it('galat input dari RPC menjadi 400, galat lain 502 tanpa membocorkan detail', async () => {
    db.rpc.mockResolvedValue({ data: null, error: { message: 'DECISION_NOTES_REQUIRED' } });
    expect((await call(body)).status).toBe(400);
    db.rpc.mockResolvedValue({ data: null, error: { message: 'connection refused 10.0.0.1' } });
    const response = await call(body);
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain('10.0.0.1');
  });
});
