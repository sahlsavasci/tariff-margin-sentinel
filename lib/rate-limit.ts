/**
 * Rate limit berbasis database (PRD 4.1, tabel `rate_limits` + RPC
 * `hit_rate_limit`). Tidak pernah menyimpan hitungan di memori proses.
 *
 * Kunci = hash IP (dengan RATE_LIMIT_SALT) + nama endpoint + panjang jendela.
 * Panjang jendela ikut kunci karena tabel memakai PK (key, window_start) dan
 * jendela 10 menit bisa berbagi window_start dengan jendela harian.
 */

import { createHash } from 'node:crypto';

import type { SupabaseClient } from '@supabase/supabase-js';

import { supabaseAdmin } from './db/server';

export interface RateLimitRule {
  windowSeconds: number;
  max: number;
}

export interface RateLimitConfig {
  simulate: readonly RateLimitRule[];
  reset: readonly RateLimitRule[];
  staging: readonly RateLimitRule[];
}

export const RATE_LIMITS: RateLimitConfig = {
  simulate: [
    { windowSeconds: 600, max: 5 },
    { windowSeconds: 86_400, max: 30 },
  ],
  reset: [{ windowSeconds: 600, max: 3 }],
  staging: [{ windowSeconds: 600, max: 60 }],
};

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

export function hashIp(ip: string, salt: string): string {
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex');
}

export function getIpHash(
  request: Request,
  salt: string | undefined = process.env.RATE_LIMIT_SALT,
): string {
  const resolvedSalt = salt?.trim();
  if (!resolvedSalt) {
    throw new Error(
      'RATE_LIMIT_SALT belum diisi. Isi env RATE_LIMIT_SALT dengan nilai rahasia acak sebelum memakai rate limit.',
    );
  }
  return hashIp(getClientIp(request), resolvedSalt);
}

export function rateLimitKey(ipHash: string, endpoint: string, windowSeconds: number): string {
  return `${ipHash}:${endpoint}:${windowSeconds}`;
}

export function secondsUntilWindowEnd(windowSeconds: number, nowMs: number = Date.now()): number {
  const nowSec = Math.floor(nowMs / 1000);
  const next = (Math.floor(nowSec / windowSeconds) + 1) * windowSeconds;
  return Math.max(1, next - nowSec);
}

export type RateLimitOutcome =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

export interface CheckRateLimitsOptions {
  client?: SupabaseClient;
  ipHash: string;
  endpoint: string;
  rules: readonly RateLimitRule[];
  nowMs?: number;
}

export async function checkRateLimits(options: CheckRateLimitsOptions): Promise<RateLimitOutcome> {
  const client = options.client ?? supabaseAdmin;
  const nowMs = options.nowMs ?? Date.now();
  let retryAfterSeconds = 0;

  for (const rule of options.rules) {
    const key = rateLimitKey(options.ipHash, options.endpoint, rule.windowSeconds);
    const { data, error } = await client.rpc('hit_rate_limit', {
      p_key: key,
      p_window_seconds: rule.windowSeconds,
      p_max: rule.max,
    });
    if (error) {
      throw new Error(`Gagal memeriksa rate limit: ${error.message}`);
    }
    if (data !== true) {
      retryAfterSeconds = Math.max(
        retryAfterSeconds,
        secondsUntilWindowEnd(rule.windowSeconds, nowMs),
      );
    }
  }

  if (retryAfterSeconds > 0) {
    return { allowed: false, retryAfterSeconds };
  }
  return { allowed: true };
}
