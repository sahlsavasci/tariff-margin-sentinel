/** Tes `POST /api/staging/bulk-approve` (PRD 6, 9.5; AC-03). */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rpc: vi.fn() }));
const limiter = vi.hoisted(() => ({ check: vi.fn() }));

vi.mock('@/lib/db/server', () => ({ supabaseAdmin: db }));
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimits: limiter.check,
  getIpHash: () => 'hash-uji',
  RATE_LIMITS: { staging: [{ limit: 60, windowSeconds: 600 }] },
}));

import { POST } from './route';

const BATCH = 'BATCH-20261230-160000';
const BODY = { batch_id: BATCH, decision_maker: 'Pricing Manager (Demo User)' };

function call(body: unknown): Promise<Response> {
  return POST(
    new Request('http://localhost/api/staging/bulk-approve', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  limiter.check.mockResolvedValue({ allowed: true });
});

describe('POST /api/staging/bulk-approve', () => {
  it('memanggil RPC tanpa angka dan mengembalikan ringkasannya', async () => {
    const summary = {
      batch_id: BATCH,
      approved: 1,
      superseded: 1,
      details: [
        { route_id: 'RT-02', result: 'APPROVED', final_rate: 2_600_000 },
        { route_id: 'RT-05', result: 'SUPERSEDED' },
      ],
    };
    db.rpc.mockResolvedValue({ data: { result: 'OK', ...summary }, error: null });
    const response = await call(BODY);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(summary);
    expect(db.rpc).toHaveBeenCalledExactlyOnceWith('bulk_approve_low_risk', {
      p_batch_id: BATCH,
      p_decision_maker: BODY.decision_maker,
      p_notes: null,
    });
  });

  it('409 NOT_PENDING bila tidak ada baris LOW_RISK yang menunggu', async () => {
    db.rpc.mockResolvedValue({
      data: { result: 'OK', batch_id: BATCH, approved: 0, superseded: 0, details: [] },
      error: null,
    });
    const response = await call(BODY);
    expect(response.status).toBe(409);
    expect((await response.json()).error_code).toBe('NOT_PENDING');
  });

  it('400 bila batch_id atau nama tidak sah', async () => {
    expect((await call({ ...BODY, batch_id: '' })).status).toBe(400);
    expect((await call({ ...BODY, decision_maker: '    ' })).status).toBe(400);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it('429 saat rate limit habis, 502 saat database gagal', async () => {
    limiter.check.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 30 });
    const limited = await call(BODY);
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBe('30');
    db.rpc.mockResolvedValue({ data: null, error: { message: 'timeout' } });
    expect((await call(BODY)).status).toBe(502);
  });
});
