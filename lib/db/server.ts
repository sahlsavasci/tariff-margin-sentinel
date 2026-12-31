/**
 * Fondasi akses Supabase server-side untuk Tariff & Margin Sentinel.
 *
 * Aturan penting:
 * - Modul ini server-only (jangan pernah diimpor dari komponen client).
 * - Kredensial hanya dari SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY
 *   (tanpa prefix publik browser).
 * - Client adalah singleton per proses (globalThis) agar aman saat hot reload.
 * - `agent_runs.trace` adalah JSONB array event SSE (PRD 8.3/9.3). Tidak ada
 *   RPC append di database, jadi penulisan memakai read-modify-write yang
 *   diserialisasi per run_id lewat antrian promise di memori proses.
 */

import 'server-only';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { SseEvent } from '../schemas';

/* ========================================================================== */
/* Env & singleton client                                                     */
/* ========================================================================== */

/**
 * Supabase client-side URL memakai origin proyek tanpa akhiran `/rest/v1`.
 * `.env.example` pernah memuat akhiran itu, jadi dinormalisasi supaya
 * `supabase-js` tidak memanggil `/rest/v1/rest/v1/...`.
 */
export function normalizeSupabaseUrl(rawUrl: string): string {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(
      'SUPABASE_URL tidak valid: harus berupa URL http(s), misalnya https://<project-ref>.supabase.co',
    );
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('SUPABASE_URL tidak valid: protokol harus http atau https.');
  }

  // Hanya buang path `/rest/v1` (dengan/tanpa slash penutup), bukan path lain.
  const path = url.pathname.replace(/\/+$/, '');
  if (path === '/rest/v1') {
    url.pathname = '';
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

function requireEnv(name: 'SUPABASE_URL' | 'SUPABASE_SERVICE_ROLE_KEY'): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `${name} belum diisi. Salin .env.example ke .env.local lalu isi ${name} dari dashboard Supabase (Project Settings -> API).`,
    );
  }
  return value;
}

function isLegacyAnonJwt(key: string): boolean {
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1], 'base64url').toString('utf8'),
    ) as { role?: unknown };
    return payload.role === 'anon';
  } catch {
    return false;
  }
}

/**
 * Supabase key baru memisahkan publishable (`sb_publishable_...`) dan secret
 * (`sb_secret_...`). Key publishable/anon berjalan sebagai role anon sehingga
 * dengan RLS tanpa policy publik hasilnya selalu kosong. Tolak lebih awal agar
 * salah konfigurasi tidak terlihat seperti tabel kosong.
 */
function assertServiceRoleKey(key: string): void {
  if (
    key.startsWith('sb_publishable_') ||
    key.startsWith('sb_anon_') ||
    isLegacyAnonJwt(key)
  ) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY berisi publishable/anon key. Gunakan secret/service-role key dari dashboard Supabase (Project Settings -> API Keys).',
    );
  }
}

type GlobalWithSupabase = typeof globalThis & {
  __tariffMarginSentinelSupabaseAdmin?: SupabaseClient;
};

/**
 * Mengembalikan singleton client service-role untuk proses ini.
 * Melempar error eksplisit bila env wajib kosong atau URL tidak valid.
 */
export function getSupabaseAdmin(): SupabaseClient {
  const g = globalThis as GlobalWithSupabase;
  if (g.__tariffMarginSentinelSupabaseAdmin) return g.__tariffMarginSentinelSupabaseAdmin;

  const url = normalizeSupabaseUrl(requireEnv('SUPABASE_URL'));
  const serviceRoleKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  assertServiceRoleKey(serviceRoleKey);

  const client = createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  g.__tariffMarginSentinelSupabaseAdmin = client;
  return client;
}

/**
 * Nama export client resmi untuk seluruh server code. Lazy: env baru
 * divalidasi saat pertama dipakai, sehingga `next build` tanpa secret tidak
 * ikut gagal. Jangan membuat client Supabase baru di file lain — impor
 * `supabaseAdmin` dari sini.
 */
export const supabaseAdmin: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    const client = getSupabaseAdmin();
    const value = Reflect.get(client, prop, client);
    return typeof value === 'function' ? value.bind(client) : value;
  },
});

/* ========================================================================== */
/* Helper agent_runs                                                          */
/* ========================================================================== */

export type AgentMode = 'AGENT' | 'FALLBACK';
export type AgentRunStatus = 'RUNNING' | 'COMPLETED' | 'FAILED';

export interface SummaryNoteRejectedTraceEvent {
  event: 'summary_note_rejected';
  message?: string;
}

export type AgentTraceEntry = SseEvent | SummaryNoteRejectedTraceEvent;

export interface AgentRunRow {
  run_id: string;
  batch_id: string;
  simulation_id: string | null;
  manager_instruction: string;
  parsed_cost_shocks: unknown;
  route_filter: string | null;
  agent_mode: AgentMode;
  status: AgentRunStatus;
  trace: AgentTraceEntry[];
  executive_summary: string | null;
  error_code: string | null;
  model_name: string;
  tool_calls_count: number;
  duration_ms: number | null;
  ip_hash: string;
  started_at: string;
  finished_at: string | null;
}

export type PublicAgentRunRow = Omit<AgentRunRow, 'ip_hash'>;

export interface CreateAgentRunInput {
  batchId: string;
  managerInstruction: string;
  agentMode: AgentMode;
  modelName: string;
  ipHash: string;
  simulationId?: string | null;
  routeFilter?: string | null;
  parsedCostShocks?: unknown;
}

export interface EnsureAgentRunInput extends CreateAgentRunInput {
  /** Bila diisi dan baris sudah ada, baris itu yang dikembalikan (idempoten). */
  runId?: string;
}

export interface AgentRunFinish {
  status: Exclude<AgentRunStatus, 'RUNNING'>;
  errorCode?: string | null;
  durationMs?: number | null;
  /** Default: waktu sekarang (ISO 8601). */
  finishedAt?: string;
  executiveSummary?: string | null;
  parsedCostShocks?: unknown;
  routeFilter?: string | null;
  simulationId?: string | null;
  toolCallsCount?: number;
}

const AGENT_RUN_COLUMNS =
  'run_id, batch_id, simulation_id, manager_instruction, parsed_cost_shocks, route_filter, agent_mode, status, trace, executive_summary, error_code, model_name, tool_calls_count, duration_ms, ip_hash, started_at, finished_at';

const PUBLIC_AGENT_RUN_COLUMNS =
  'run_id, batch_id, simulation_id, manager_instruction, parsed_cost_shocks, route_filter, agent_mode, status, trace, executive_summary, error_code, model_name, tool_calls_count, duration_ms, started_at, finished_at';

function toInsertRow(input: CreateAgentRunInput, runId: string) {
  return {
    run_id: runId,
    batch_id: input.batchId,
    simulation_id: input.simulationId ?? null,
    manager_instruction: input.managerInstruction,
    parsed_cost_shocks: input.parsedCostShocks ?? null,
    route_filter: input.routeFilter ?? null,
    agent_mode: input.agentMode,
    status: 'RUNNING',
    trace: [],
    model_name: input.modelName,
    ip_hash: input.ipHash,
  };
}

/** Membuat baris agent_runs baru dengan status RUNNING dan trace kosong. */
export async function createAgentRun(input: CreateAgentRunInput): Promise<AgentRunRow> {
  const runId = crypto.randomUUID();
  const { data, error } = await supabaseAdmin
    .from('agent_runs')
    .insert(toInsertRow(input, runId))
    .select(AGENT_RUN_COLUMNS)
    .single();

  if (error) {
    throw new Error(`Gagal membuat agent_runs: ${error.message}`);
  }
  return data as AgentRunRow;
}

/**
 * Idempoten: bila `input.runId` sudah ada, kembalikan baris itu; bila belum,
 * buat baris baru. Tanpa `runId`, selalu membuat baris baru.
 */
export async function ensureAgentRun(input: EnsureAgentRunInput): Promise<AgentRunRow> {
  if (!input.runId) return createAgentRun(input);

  const { data: existing, error: selectError } = await supabaseAdmin
    .from('agent_runs')
    .select(AGENT_RUN_COLUMNS)
    .eq('run_id', input.runId)
    .maybeSingle();

  if (selectError) {
    throw new Error(`Gagal membaca agent_runs: ${selectError.message}`);
  }
  if (existing) return existing as AgentRunRow;

  const { data, error } = await supabaseAdmin
    .from('agent_runs')
    .insert(toInsertRow(input, input.runId))
    .select(AGENT_RUN_COLUMNS)
    .single();

  if (error) {
    // Balapan dengan proses lain: baris sudah dibuat di antara SELECT dan INSERT.
    if (error.code === '23505') {
      const { data: raced, error: racedError } = await supabaseAdmin
        .from('agent_runs')
        .select(AGENT_RUN_COLUMNS)
        .eq('run_id', input.runId)
        .single();
      if (!racedError && raced) return raced as AgentRunRow;
    }
    throw new Error(`Gagal membuat agent_runs: ${error.message}`);
  }
  return data as AgentRunRow;
}

/* -------------------------------------------------------------------------- */
/* Lock simulasi (PRD 4.1)                                                    */
/* -------------------------------------------------------------------------- */

export const RUN_LOCK_STALE_MS = 90_000;

export function isRunLockExpired(startedAt: string, nowMs: number = Date.now()): boolean {
  const started = Date.parse(startedAt);
  if (!Number.isFinite(started)) return true;
  return nowMs - started >= RUN_LOCK_STALE_MS;
}

export interface RunningRunLock {
  run_id: string;
  started_at: string;
}

/**
 * Mengembalikan run RUNNING yang masih aktif (< 90 detik). Run RUNNING yang
 * sudah kedaluwarsa ditandai FAILED (`AGENT_TIMEOUT`) agar tidak mengunci
 * selamanya, lalu diabaikan.
 */
export async function getActiveRunLock(nowMs: number = Date.now()): Promise<RunningRunLock | null> {
  const { data, error } = await supabaseAdmin
    .from('agent_runs')
    .select('run_id, started_at')
    .eq('status', 'RUNNING')
    .order('started_at', { ascending: false });

  if (error) {
    throw new Error(`Gagal memeriksa lock simulasi: ${error.message}`);
  }

  const rows = (data ?? []) as unknown as RunningRunLock[];
  const active = rows.find((row) => !isRunLockExpired(row.started_at, nowMs));
  const stale = rows.filter((row) => isRunLockExpired(row.started_at, nowMs));

  if (stale.length > 0) {
    const { error: updateError } = await supabaseAdmin
      .from('agent_runs')
      .update({
        status: 'FAILED',
        error_code: 'AGENT_TIMEOUT',
        finished_at: new Date(nowMs).toISOString(),
      })
      .in(
        'run_id',
        stale.map((row) => row.run_id),
      )
      .eq('status', 'RUNNING');
    if (updateError) {
      throw new Error(`Gagal melepas lock simulasi kedaluwarsa: ${updateError.message}`);
    }
  }

  return active ?? null;
}

/* -------------------------------------------------------------------------- */
/* Antrian tulis per run_id                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Antrian di memori proses, satu rantai promise per run_id. Setiap operasi
 * membaca trace terbaru lalu menulis array baru, sehingga dua event yang
 * berdekatan tidak saling menimpa (last-write-wins).
 */
const writeQueues = new Map<string, Promise<void>>();

function enqueueRunWrite<T>(runId: string, task: () => Promise<T>): Promise<T> {
  const previous = writeQueues.get(runId) ?? Promise.resolve();
  const result = previous.then(task);
  const tail = result.then(
    () => undefined,
    () => undefined,
  );
  writeQueues.set(runId, tail);
  void tail.then(() => {
    if (writeQueues.get(runId) === tail) writeQueues.delete(runId);
  });
  return result;
}

/**
 * Menambahkan satu event SSE ke `agent_runs.trace` secara berurutan per run.
 * Bila `finish` diisi, status akhir (`COMPLETED`/`FAILED`), `finished_at`,
 * `duration_ms`, dan `error_code` diupdate dalam operasi tulis yang sama.
 */
export async function appendAgentRunTrace(
  runId: string,
  entry: AgentTraceEntry,
  finish?: AgentRunFinish,
): Promise<void> {
  return enqueueRunWrite(runId, async () => {
    const { data: current, error: selectError } = await supabaseAdmin
      .from('agent_runs')
      .select('trace')
      .eq('run_id', runId)
      .maybeSingle();

    if (selectError) {
      throw new Error(`Gagal membaca trace agent_runs: ${selectError.message}`);
    }
    if (!current) {
      throw new Error(`agent_runs ${runId} tidak ditemukan saat menulis trace.`);
    }
    if (!Array.isArray(current.trace)) {
      throw new Error(
        `agent_runs.trace untuk ${runId} bukan array JSONB; menolak menimpa data.`,
      );
    }

    const updatedTrace = [...(current.trace as AgentTraceEntry[]), entry];
    const update: Record<string, unknown> = { trace: updatedTrace };

    if (finish) {
      update.status = finish.status;
      update.finished_at = finish.finishedAt ?? new Date().toISOString();
      if (finish.durationMs !== undefined) update.duration_ms = finish.durationMs;
      if (finish.errorCode !== undefined) update.error_code = finish.errorCode;
      if (finish.executiveSummary !== undefined) {
        update.executive_summary = finish.executiveSummary;
      }
      if (finish.parsedCostShocks !== undefined) {
        update.parsed_cost_shocks = finish.parsedCostShocks;
      }
      if (finish.routeFilter !== undefined) update.route_filter = finish.routeFilter;
      if (finish.simulationId !== undefined) update.simulation_id = finish.simulationId;
      if (finish.toolCallsCount !== undefined) update.tool_calls_count = finish.toolCallsCount;
    }

    const { data: updated, error: updateError } = await supabaseAdmin
      .from('agent_runs')
      .update(update)
      .eq('run_id', runId)
      .select('run_id')
      .maybeSingle();

    if (updateError) {
      throw new Error(`Gagal menulis trace agent_runs: ${updateError.message}`);
    }
    if (!updated) {
      throw new Error(`agent_runs ${runId} tidak ditemukan saat menulis trace.`);
    }
  });
}

/** Memperbarui kolom ringkasan/akhir run tanpa menambah event trace. */
export async function finishAgentRun(runId: string, finish: AgentRunFinish): Promise<void> {
  return enqueueRunWrite(runId, async () => {
    const update: Record<string, unknown> = {
      status: finish.status,
      finished_at: finish.finishedAt ?? new Date().toISOString(),
    };
    if (finish.durationMs !== undefined) update.duration_ms = finish.durationMs;
    if (finish.errorCode !== undefined) update.error_code = finish.errorCode;
    if (finish.executiveSummary !== undefined) {
      update.executive_summary = finish.executiveSummary;
    }
    if (finish.parsedCostShocks !== undefined) {
      update.parsed_cost_shocks = finish.parsedCostShocks;
    }
    if (finish.routeFilter !== undefined) update.route_filter = finish.routeFilter;
    if (finish.simulationId !== undefined) update.simulation_id = finish.simulationId;
    if (finish.toolCallsCount !== undefined) update.tool_calls_count = finish.toolCallsCount;

    const { data, error } = await supabaseAdmin
      .from('agent_runs')
      .update(update)
      .eq('run_id', runId)
      .select('run_id')
      .maybeSingle();

    if (error) {
      throw new Error(`Gagal memperbarui agent_runs: ${error.message}`);
    }
    if (!data) {
      throw new Error(`agent_runs ${runId} tidak ditemukan saat finalisasi.`);
    }
  });
}

/** Run terbaru tanpa kolom ip_hash (PRD 9.5). */
export async function getLatestAgentRun(): Promise<PublicAgentRunRow | null> {
  const { data, error } = await supabaseAdmin
    .from('agent_runs')
    .select(PUBLIC_AGENT_RUN_COLUMNS)
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal membaca agent_runs terbaru: ${error.message}`);
  }
  return (data as unknown as PublicAgentRunRow | null) ?? null;
}
