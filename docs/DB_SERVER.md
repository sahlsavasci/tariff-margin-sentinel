# `lib/db/server.ts` — Kontrak Fondasi DB & Agent Runtime

Dokumen ini menjelaskan export dan perilaku `lib/db/server.ts` yang dipakai bersama
oleh endpoint agent (`POST /api/agent/simulate`, `POST /api/agent/fallback`,
`GET /api/agent-runs/latest`) dan `lib/agent/`.

## Lingkup & aturan

- **Server-only.** Baris pertama file adalah `import 'server-only'`. Jangan pernah
  mengimpor modul ini dari komponen client (`'use client'`), dan jangan menambah
  prefix `NEXT_PUBLIC_` pada kredensial.
- **Env wajib:** `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY`. Nilai dibaca dari
  `.env.local` (lokal) atau Environment Variables Vercel.
  - Bila kosong, error yang dilempar menyebut nama variabelnya secara eksplisit.
  - `SUPABASE_URL` dinormalisasi: akhiran `/rest/v1` (dengan atau tanpa slash)
    dibuang, karena `supabase-js` menambahkan path itu sendiri. URL non-http(s)
    atau tidak valid ditolak dengan error jelas.
  - `SUPABASE_SERVICE_ROLE_KEY` harus berupa secret/service-role key
    (`sb_secret_...` atau legacy `service_role` JWT), bukan publishable/anon key
    (`sb_publishable_...` / `sb_anon_...` / JWT role `anon`). Key publishable
    ditolak lebih awal agar tidak tampak seperti tabel kosong di balik RLS.
- **Singleton per proses.** Client disimpan di `globalThis` dengan kunci
  `__tariffMarginSentinelSupabaseAdmin`, sehingga hot reload lokal tidak membuat
  client baru. Opsi auth: `persistSession: false`, `autoRefreshToken: false`,
  `detectSessionInUrl: false`.
- **Lazy init.** Env baru divalidasi saat client pertama kali dipakai, bukan saat
  modul diimpor, agar `next build` tanpa secret tidak ikut gagal.
- **Privilege database.** Migrasi `20261230000005_service_role_grants.sql`
  memberi `service_role` hak yang dibutuhkan aplikasi, lalu
  `20261231000006_revoke_default_service_role_grants.sql` mencabut sisa default
  grant Supabase yang lebih luas dan memberi ulang hanya hak minimal. Role
  aplikasi tidak punya `UPDATE`/`DELETE` pada `routes`/`route_costs`, tidak punya
  tulis pada `audit_logs`, tidak punya `DELETE` pada `agent_runs`, `simulations`,
  atau `rate_staging`, dan tidak punya akses langsung ke `rate_limits` (hanya
  lewat RPC `hit_rate_limit`). Perubahan tarif hanya lewat RPC `SECURITY DEFINER`.

## Export

| Export | Tipe | Keterangan |
| :--- | :--- | :--- |
| `supabaseAdmin` | `SupabaseClient` (Proxy lazy) | **Nama export client resmi.** Semua kode server mengimpor ini. Jangan membuat `createClient` baru di file lain. |
| `getSupabaseAdmin()` | `() => SupabaseClient` | Mengembalikan singleton yang sama; melempar error validasi env/key. |
| `normalizeSupabaseUrl(rawUrl)` | `(string) => string` | Normalisasi URL Supabase (fungsi murni). |
| `createAgentRun(input)` | `(CreateAgentRunInput) => Promise<AgentRunRow>` | Insert baris `agent_runs` baru: `status = 'RUNNING'`, `trace = []`. |
| `ensureAgentRun(input)` | `(EnsureAgentRunInput) => Promise<AgentRunRow>` | Idempoten. Bila `input.runId` sudah ada, kembalikan baris itu; jika belum, buat dengan `run_id` tersebut. Tanpa `runId`, sama dengan `createAgentRun`. |
| `appendAgentRunTrace(runId, entry, finish?)` | `(string, AgentTraceEntry, AgentRunFinish?) => Promise<void>` | Menambah satu event ke `trace` lewat antrian berurutan per `runId`. Bila `finish` diisi, status akhir dan kolom terkait ikut diupdate dalam tulis yang sama. |
| `finishAgentRun(runId, finish)` | `(string, AgentRunFinish) => Promise<void>` | Memperbarui status akhir, `finished_at`, `duration_ms`, `error_code`, dan kolom ringkasan tanpa menambah event trace. |
| `getActiveRunLock(nowMs?)` | `(number?) => Promise<RunningRunLock \| null>` | Mengembalikan run `RUNNING` yang aktif (< 90 detik). Run `RUNNING` kedaluwarsa ditandai `FAILED` dengan `AGENT_TIMEOUT`. |
| `isRunLockExpired(startedAt, nowMs?)` | `(string, number?) => boolean` | Cek kedaluwarsa lock (90 detik, `RUN_LOCK_STALE_MS`). |
| `getLatestAgentRun()` | `() => Promise<PublicAgentRunRow \| null>` | Run terbaru untuk polling `GET /api/agent-runs/latest`, tanpa kolom `ip_hash`. |

Tipe pendukung: `AgentMode` (`AGENT` | `FALLBACK`), `AgentRunStatus`
(`RUNNING` | `COMPLETED` | `FAILED`), `AgentRunRow`, `PublicAgentRunRow`,
`AgentTraceEntry`, `SummaryNoteRejectedTraceEvent`, `CreateAgentRunInput`,
`EnsureAgentRunInput`, `AgentRunFinish`, `RunningRunLock`.

### Bentuk input `createAgentRun` / `ensureAgentRun`

```ts
{
  batchId: string;            // BATCH-YYYYMMDD-HHMMSS
  managerInstruction: string;
  agentMode: 'AGENT' | 'FALLBACK';
  modelName: string;          // GEMINI_MODEL atau nama model pinned
  ipHash: string;             // hash IP, wajib (NOT NULL di DB)
  simulationId?: string | null;
  routeFilter?: string | null;
  parsedCostShocks?: unknown; // JSONB
  runId?: string;             // khusus ensureAgentRun
}
```

### Bentuk `AgentRunFinish`

```ts
{
  status: 'COMPLETED' | 'FAILED';
  errorCode?: string | null;      // disimpan ke kolom error_code
  durationMs?: number | null;     // disimpan ke kolom duration_ms
  finishedAt?: string;            // default: waktu sekarang (ISO 8601)
  executiveSummary?: string | null;
  parsedCostShocks?: unknown;
  routeFilter?: string | null;
  simulationId?: string | null;
  toolCallsCount?: number;
}
```

## Bentuk `agent_runs.trace`

- Kolom `trace` adalah **`JSONB` array** event SSE (PRD 8.3/9.3), default `'[]'`.
  Bukan objek.
- Isi event mengikuti `AgentTraceEntry` (`SseEvent` di `lib/schemas.ts`), dengan
  tambahan event trace-only `summary_note_rejected`. Setelah perubahan amplop
  event `{ event, data }` dari PR loop agen masuk `main`, tipe ini diselaraskan
  menjadi `SseEvent` dengan amplop penuh.
- `appendAgentRunTrace` membaca array terbaru, menambah entry di akhir, lalu
  menulis array baru. Bila `trace` di DB ternyata bukan array, helper melempar
  error dan **tidak** menimpa data.

## Konkurensi penulisan trace

- **Tidak ada RPC append** untuk `agent_runs` di migrasi. Sesuai AGENTS §5, jangan
  menambah RPC baru; penulisan dilakukan aplikasi dengan service role.
- `appendAgentRunTrace` dan `finishAgentRun` memakai **antrian promise di memori
  proses**, satu rantai per `run_id`. Event yang dipanggil berdekatan tetap
  dieksekusi berurutan dan tidak saling menimpa.
- **Batasan:** antrian hanya melindungi satu proses Node. Aman untuk satu run
  yang dijalankan dalam satu invocation. Jangan menulis trace untuk `run_id` yang
  sama dari beberapa serverless instance secara paralel.
- Pemeriksaan lock (`getActiveRunLock`) lalu pembuatan run (`createAgentRun`)
  saat ini bukan satu transaksi atomik; dua request yang benar-benar bersamaan
  masih bisa sama-sama lolos. Ini batasan yang diketahui sampai ada klaim lock
  atomik di database (perlu persetujuan PRD bila menambah index/RPC).

## Handoff ke `lib/agent/`

`lib/agent/` dan route handler cukup memakai:

```ts
import { supabaseAdmin, appendAgentRunTrace } from '@/lib/db/server';
```

Jangan membuat client Supabase baru, jangan mengimpor kunci langsung dari
`process.env`, dan jangan menulis ke `routes` / `audit_logs` secara langsung —
perubahan tarif hanya lewat RPC `resolve_staging_decision` atau
`bulk_approve_low_risk`.

## Uji manual cepat

```bash
# Butuh .env.local terisi dengan service-role key asli dan migrasi diterapkan
curl -s "$SUPABASE_URL/rest/v1/routes?select=route_id&limit=10" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY"
```

Hasil yang benar: array berisi 6 rute seed (`RT-01` s.d. `RT-06`). `[]` berarti
key masih publishable/anon atau RLS aktif tanpa policy.
