/**
 * lib/staging/http.ts — potongan HTTP bersama untuk `POST /api/staging/*`
 * (PRD 4.1, 9.5). Pemilik: Sahl. Tidak ada rumus atau aturan bisnis di sini.
 */

import type { z } from 'zod';

import { checkRateLimits, getIpHash, RATE_LIMITS } from '../rate-limit';
import type { ErrorCode } from '../schemas';

export function jsonResponse(
  body: unknown,
  status: number,
  headers?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });
}

export function errorResponse(status: number, code: ErrorCode, message: string): Response {
  return jsonResponse({ error_code: code, message }, status);
}

export function validationError(message: string): Response {
  return errorResponse(400, 'VALIDATION_ERROR', message);
}

/** Galat database. Kode mengikuti endpoint lain; detail hanya masuk log server. */
export function databaseError(label: string, error: unknown): Response {
  console.error(`[${label}]`, error instanceof Error ? error.message : error);
  return errorResponse(502, 'AGENT_UNAVAILABLE', 'Database belum bisa dihubungi. Coba lagi.');
}

/**
 * Spasi di tepi `decision_maker` dan `decision_notes` dibuang sebelum validasi,
 * karena RPC juga menghitung panjang tanpa spasi tepi. Tanpa ini, nama berisi
 * tiga spasi lolos Zod lalu gagal di database.
 */
function trimDecisionText(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return raw;
  const body: Record<string, unknown> = { ...raw };
  for (const key of ['decision_maker', 'decision_notes']) {
    const value = body[key];
    if (typeof value === 'string') body[key] = value.trim();
  }
  // Form mengirim catatan kosong sebagai ""; artinya sama dengan tidak diisi.
  if (body.decision_notes === '') delete body.decision_notes;
  return body;
}

export async function readDecisionBody<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<{ data: z.infer<T> } | { response: Response }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return { response: validationError('Body harus berupa JSON yang valid.') };
  }
  const parsed = schema.safeParse(trimDecisionText(raw));
  if (parsed.success) return { data: parsed.data };
  const message = parsed.error.issues
    .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
    .join('; ');
  return { response: validationError(message) };
}

/** 60 per 10 menit per IP, satu kuota untuk semua `POST /api/staging/*` (PRD 4.1). */
export async function stagingRateLimit(request: Request): Promise<Response | null> {
  const outcome = await checkRateLimits({
    ipHash: getIpHash(request),
    endpoint: 'staging',
    rules: RATE_LIMITS.staging,
  });
  if (outcome.allowed) return null;
  return jsonResponse(
    { error_code: 'RATE_LIMITED', retry_after_seconds: outcome.retryAfterSeconds },
    429,
    { 'Retry-After': String(outcome.retryAfterSeconds) },
  );
}

/** `RAISE EXCEPTION` dari RPC yang berarti input salah, bukan gangguan database. */
const RPC_INPUT_ERRORS: Record<string, string> = {
  STAGING_NOT_FOUND: 'Usulan tarif tidak ditemukan.',
  INVALID_DECISION_MAKER: 'decision_maker harus 3 sampai 100 karakter.',
  INVALID_ACTION: 'action tidak dikenal.',
  ADJUSTED_NOT_MULTIPLE_OF_1000: 'adjusted_rate harus kelipatan Rp1.000.',
  ADJUSTED_BELOW_COST: 'adjusted_rate harus lebih besar dari biaya per trip setelah guncangan.',
  ADJUSTED_EXCEEDS_115_PERCENT: 'adjusted_rate maksimal 115% dari tarif lama.',
  DECISION_NOTES_REQUIRED: 'decision_notes wajib, minimal 10 karakter.',
};

export function rpcErrorResponse(label: string, message: string): Response {
  const known = Object.keys(RPC_INPUT_ERRORS).find((code) => message.includes(code));
  return known
    ? validationError(RPC_INPUT_ERRORS[known])
    : databaseError(label, new Error(message));
}
