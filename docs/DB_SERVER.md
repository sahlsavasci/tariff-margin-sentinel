# `lib/db/server.ts` — Kontrak Fondasi DB & Handoff CP-2

Dokumen ini menjelaskan export dan perilaku `lib/db/server.ts` yang dipakai bersama
oleh T-03 (SSE + trace) dan CP-2 (evaluate, staging, tools).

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
- **Singleton per proses.** Client disimpan di `globalThis` dengan kunci
  `__tariffMarginSentinelSupabaseAdmin`, sehingga hot reload lokal tidak membuat
  client baru. Opsi auth: `persistSession: false`, `autoRefreshToken: false`,
  `detectSessionInUrl: false`.
- **Lazy init.** Env baru divalidasi saat client pertama kali dipakai, bukan saat
  modul diimpor, agar `next build` tanpa secret tidak ikut gagal.

## Export

| Export | Tipe | Keterangan |
| :--- | :--- | :--- |
| `supabaseAdmin` | `SupabaseClient` (Proxy lazy) | **Nama export client resmi.** Semua kode server (`evaluate.ts`, `staging.ts`, `tools.ts`, route handler) mengimpor ini. Jangan membuat `createClient` baru di file lain. |
| `getSupabaseAdmin()` | `() => SupabaseClient` | Mengembalikan singleton yang sama; melempar error validasi env. |
| `normalizeSupabaseUrl(rawUrl)` | `(string) => string` | Normalisasi URL Supabase (fungsi murni). |
| `createAgentRun(input)` | `(CreateAgentRunInput) => Promise<AgentRunRow>` | Insert baris `agent_runs` baru: `status = 'RUNNING'`, `trace = []`. |
| `ensureAgentRun(input)` | `(EnsureAgentRunInput) => Promise<AgentRunRow>` | Idempoten. Bila `input.runId` sudah ada, kembalikan baris itu; jika belum, buat dengan `run_id` tersebut. Tanpa `runId`, sama dengan `createAgentRun`. |
| `appendAgentRunTrace(runId, entry, finish?)` | `(string, SseEvent, AgentRunFinish?) => Promise<void>` | Menambah satu event SSE ke `trace` lewat antrian berurutan per `runId`. Bila `finish` diisi, status akhir dan kolom terkait ikut diupdate dalam tulis yang sama. |

Tipe pendukung: `AgentMode` (`AGENT` | `FALLBACK`), `AgentRunStatus`
(`RUNNING` | `COMPLETED` | `FAILED`), `AgentRunRow`, `CreateAgentRunInput`,
`EnsureAgentRunInput`, `AgentRunFinish`.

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
  errorCode?: string | null;  // disimpan ke kolom error_code
  durationMs?: number | null; // disimpan ke kolom duration_ms
  finishedAt?: string;        // default: waktu sekarang (ISO 8601)
}
```

## Bentuk `agent_runs.trace`

- Kolom `trace` adalah **`JSONB` array** event SSE (PRD 8.3/9.3), default `'[]'`.
  Bukan objek.
- Setiap elemen mengikuti `SseEventSchema` di `lib/schemas.ts`, contoh:
  `{ "event": "plan", "text": "..." }`,
  `{ "event": "run_completed", "run_id": "...", "duration_ms": 1234 }`.
- `appendAgentRunTrace` membaca array terbaru, menambah entry di akhir, lalu
  menulis array baru. Bila `trace` di DB ternyata bukan array, helper melempar
  error dan **tidak** menimpa data.

## Konkurensi penulisan trace

- **Tidak ada RPC append** untuk `agent_runs` di migrasi. Sesuai AGENTS §5, jangan
  menambah RPC baru; penulisan dilakukan aplikasi dengan service role.
- `appendAgentRunTrace` memakai **antrian promise di memori proses**, satu rantai
  per `run_id`. Event yang dipanggil berdekatan (mis. tanpa `await`) tetap
  dieksekusi berurutan dan tidak saling menimpa. Rantai tetap berjalan setelah
  satu operasi gagal; error dikembalikan ke pemanggil operasi tersebut.
- **Batasan:** antrian hanya melindungi satu proses Node. Aman untuk satu run
  yang dijalankan dalam satu invocation (seperti loop SSE saat ini). Jangan
  menulis trace untuk `run_id` yang sama dari beberapa serverless instance
  secara paralel.

## Handoff ke CP-2

`evaluate.ts`, `staging.ts`, dan `tools.ts` cukup memakai:

```ts
import { supabaseAdmin, appendAgentRunTrace } from '@/lib/db/server';

const { data, error } = await supabaseAdmin.from('routes').select('*');
```

Jangan membuat client Supabase baru, jangan mengimpor kunci langsung dari
`process.env`, dan jangan menulis ke `routes` / `audit_logs` secara langsung —
perubahan tarif hanya lewat RPC `resolve_staging_decision` atau
`bulk_approve_low_risk`.

## Pemakaian di route SSE (`app/api/agent/simulate/route.ts`)

- Setiap event ditulis ke trace **lebih dulu** (`appendAgentRunTrace`), baru
  di-enqueue ke stream SSE.
- `request.signal` hanya menandai `clientDisconnected`; loop dan penulisan trace
  tidak bergantung padanya.
- Pekerjaan loop dibungkus `after()` dari `next/server` agar invocation tetap
  hidup sampai flush trace terakhir selesai meski klien memutus koneksi.
- `maxDuration = 60`, `runtime = 'nodejs'`.

## Uji manual cepat

```bash
# Happy path (butuh .env.local terisi dan migrasi sudah diterapkan)
curl -N -X POST http://localhost:3000/api/agent/simulate

# Klien putus: hentikan dengan Ctrl+C di tengah stream, lalu cek baris agent_runs
# di Supabase: trace tetap berlanjut sampai run_completed dan status = COMPLETED.
```

Cek cepat ketersediaan tabel (menggantikan nama env dengan nilai lokal):

```bash
curl -s "$SUPABASE_URL/rest/v1/agent_runs?select=run_id&limit=1" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY"
```
