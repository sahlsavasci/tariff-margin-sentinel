import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';

import {
  RATE_LIMITS,
  checkRateLimits,
  getClientIp,
  hashIp,
  rateLimitKey,
  secondsUntilWindowEnd,
} from './rate-limit';

function fakeClient(responses: boolean[]) {
  const queue = [...responses];
  const rpc = vi.fn(async () => ({ data: queue.shift() ?? true, error: null }));
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe('rate limit helpers', () => {
  it('hash IP deterministik dengan salt dan tidak memuat IP asli', () => {
    const a = hashIp('203.0.113.5', 'salt-1');
    const b = hashIp('203.0.113.5', 'salt-1');
    const c = hashIp('203.0.113.5', 'salt-2');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toHaveLength(64);
    expect(a).not.toContain('203.0.113.5');
  });

  it('mengambil IP pertama dari x-forwarded-for, lalu x-real-ip', () => {
    const forwarded = new Request('http://localhost', {
      headers: { 'x-forwarded-for': ' 198.51.100.7, 10.0.0.1' },
    });
    expect(getClientIp(forwarded)).toBe('198.51.100.7');
    const real = new Request('http://localhost', { headers: { 'x-real-ip': '192.0.2.9' } });
    expect(getClientIp(real)).toBe('192.0.2.9');
    expect(getClientIp(new Request('http://localhost'))).toBe('unknown');
  });

  it('menghitung sisa waktu jendela tetap', () => {
    expect(secondsUntilWindowEnd(600, 600_000)).toBe(600);
    expect(secondsUntilWindowEnd(600, 600_000 + 60_000)).toBe(540);
  });

  it('memanggil hit_rate_limit untuk setiap jendela dan mengembalikan 429 saat salah satu penuh', async () => {
    const { client, rpc } = fakeClient([true, false]);
    const outcome = await checkRateLimits({
      client,
      ipHash: 'a'.repeat(64),
      endpoint: 'simulate',
      rules: RATE_LIMITS.simulate,
      nowMs: 86_400_000 + 1_000,
    });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledWith('hit_rate_limit', {
      p_key: rateLimitKey('a'.repeat(64), 'simulate', 600),
      p_window_seconds: 600,
      p_max: 5,
    });
    expect(outcome.allowed).toBe(false);
    if (!outcome.allowed) {
      expect(outcome.retryAfterSeconds).toBeGreaterThan(0);
    }
  });

  it('mengizinkan bila semua jendela di bawah batas', async () => {
    const { client } = fakeClient([true, true]);
    const outcome = await checkRateLimits({
      client,
      ipHash: 'b'.repeat(64),
      endpoint: 'simulate',
      rules: RATE_LIMITS.simulate,
    });
    expect(outcome).toEqual({ allowed: true });
  });

  it('melempar error bila RPC gagal (tidak fail-open diam-diam)', async () => {
    const client = {
      rpc: vi.fn(async () => ({ data: null, error: { message: 'db mati' } })),
    } as unknown as SupabaseClient;
    await expect(
      checkRateLimits({
        client,
        ipHash: 'c'.repeat(64),
        endpoint: 'simulate',
        rules: RATE_LIMITS.simulate,
      }),
    ).rejects.toThrow(/rate limit/);
  });
});
