/**
 * GET /api/agent-runs/latest — trace dan ringkasan run terakhir (PRD 9.5).
 * Dipakai UI untuk pemulihan setelah SSE putus (polling tiap 2 detik).
 * Kolom `ip_hash` tidak pernah dikirim.
 */

import {
  getLatestAgentRun,
  type AgentTraceEntry,
  type PublicAgentRunRow,
} from '@/lib/db/server';

function toTraceEnvelope(entry: AgentTraceEntry): { event: string; data: Record<string, unknown> } {
  const record = entry as unknown as Record<string, unknown>;
  const event = typeof record.event === 'string' ? record.event : 'unknown';
  if (
    typeof record.data === 'object' &&
    record.data !== null &&
    !Array.isArray(record.data) &&
    Object.keys(record).every((key) => key === 'event' || key === 'data')
  ) {
    return { event, data: record.data as Record<string, unknown> };
  }
  const data: Record<string, unknown> = { ...record };
  delete data.event;
  return { event, data };
}

export function serializeLatestRun(row: PublicAgentRunRow) {
  const trace = Array.isArray(row.trace) ? row.trace.map(toTraceEnvelope) : [];
  return {
    run_id: row.run_id,
    batch_id: row.batch_id,
    simulation_id: row.simulation_id,
    status: row.status,
    agent_mode: row.agent_mode,
    manager_instruction: row.manager_instruction,
    parsed_cost_shocks: row.parsed_cost_shocks,
    route_filter: row.route_filter,
    executive_summary: row.executive_summary,
    error_code: row.error_code,
    model_name: row.model_name,
    tool_calls_count: row.tool_calls_count,
    duration_ms: row.duration_ms,
    started_at: row.started_at,
    finished_at: row.finished_at,
    trace,
  };
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export async function GET(request?: Request): Promise<Response> {
  // Membaca URL request menandai route ini dinamis tanpa `connection()`
  // (yang melempar di luar request scope saat diuji langsung dengan Vitest).
  void request?.url;
  try {
    const row = await getLatestAgentRun();
    if (!row) return jsonResponse({ run: null }, 200);
    return jsonResponse({ run: serializeLatestRun(row) }, 200);
  } catch (error) {
    console.error(
      '[agent-runs/latest] gagal membaca run:',
      error instanceof Error ? error.message : error,
    );
    return jsonResponse({ error_code: 'AGENT_UNAVAILABLE' }, 502);
  }
}
