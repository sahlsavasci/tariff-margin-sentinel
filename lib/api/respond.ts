/**
 * lib/api/respond.ts — respons JSON untuk endpoint pendukung (PRD 9.5).
 * Detail galat database hanya masuk log server, tidak dikirim ke klien.
 */

export function jsonResponse(
  body: unknown,
  status = 200,
  headers?: Record<string, string>,
): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

/** Kode 502 mengikuti endpoint agen; PRD belum punya kode khusus database. */
export function databaseError(label: string, error: unknown): Response {
  console.error(`[${label}]`, error instanceof Error ? error.message : error);
  return jsonResponse(
    { error_code: 'AGENT_UNAVAILABLE', message: 'Database belum bisa dihubungi. Coba lagi.' },
    502,
  );
}
