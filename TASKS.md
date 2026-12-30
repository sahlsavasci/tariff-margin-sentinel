# TASKS.md — Daftar Tugas Aktif

**Proyek:** Tariff & Margin Sentinel · **Tech League 2026** (GDG on Campus IPB University), Software Development
**Terakhir diperbarui:** 29 Desember 2026
**Sumber kebenaran:** `docs/PRD.md` v1.8 > `docs/PROJECT_CONTEXT.md` v1.4 > `TASKS.md` > percakapan chat. Aturan Git: `docs/GIT_WORKFLOW.md`

> `TASKS.md` adalah **satu-satunya** daftar tugas aktif. Centang `[x]` hanya jika Definition of Done terpenuhi: acceptance criteria PRD Bagian 12 lulus, PR direview dan Vercel Preview lolos, UI diuji di desktop dan 375 px, invariant tidak dilanggar.
> Hambatan > 4 jam langsung diangkat ke grup. Perubahan kontrak API/skema: usulkan di grup → ubah PRD → baru ubah kode.

**PIC:** **S** = Sahl · **D** = Dzulqarnain · **A** = Array

---

## Tanggal Kritis

| Tanggal | Peristiwa | Catatan |
| :--- | :--- | :--- |
| **20 Des 2026** | Persetujuan dokumen + persiapan repo dan akses | Belum ada pekerjaan yang dimulai; jadwal awal 12–19 Des tidak berjalan |
| **≤ 22 Des 2026** | Spike SSE + Gemini (loop dummy) di Vercel Preview | `maxDuration` 60 dtk, `waitUntil`/`after`, perilaku saat klien putus |
| **≤ 23 Des 2026** | **CP-1** | Skeleton live + golden tests hijau |
| **30 Des 2026** (semula 25 Des) | **CP-2** | Migrasi dan RPC ada; jalur deterministik jalan di Preview tanpa Gemini |
| **31 Des 2026** (semula 27 Des) | **CP-3** | Agen end-to-end di Preview; uji penuh SSE + Gemini |
| **2 Jan 2027** (semula 29 Des) | **CP-4: smoke test publik** | Dari HP dan jaringan luar, semua anggota |
| **30 Des – 3 Jan** | Aset lomba; bug bash setelah CP-4 (2 Jan); video direkam 3 Jan setelah merge terakhir | Setelah CP-4 hanya bug kritis, tanpa fitur baru |
| **5 Jan 2027** | **Target unggah tim** | Semua berkas dan tautan final; smoke test ulang |
| **6 Jan 2027, 23.59 WIB** | **Batas unggah Preliminary + code freeze** | Terlambat 1 menit = ditolak |
| **11 Jan 2027** | Pengumuman 5 finalis | Konfirmasi kehadiran finalis paling lambat 11 Jan 23.59 WIB |
| **12 Jan 2027** | Technical Meeting finalis (Zoom) | |
| **11–19 Jan 2027** | Voting favorit | App, repo, video, QR poster wajib hidup tanpa login sampai **19 Jan 23.59 WIB** |
| **16 Jan 2027, 23.59 WIB** | Unggah pitch deck | Lihat Bagian 8 |
| **17 Jan 2027** | Final via Zoom | 10 menit presentasi + live demo, 10 menit Q&A teknis untuk semua anggota |

## Status dan Keputusan 29 Des

> Catatan per 29 Des. **Sudah ditetapkan Sahl (29 Des):** provider agen, jadwal baru, dan pemilik handler. **Belum diputuskan:** pemilik tampilan dan penerapan rencana pemangkasan. Jadwal baru dan pemindahan handler dicatat di PRD Bagian 14 (dan dokumen terkait) lewat PR yang disetujui kedua anggota lain; rencana pemangkasan hanya berlaku setelah revisi PRD disetujui ketiga anggota (Invariant 8).

- **CP-1 tercapai sebagian, terlambat** (28 Des): `lib/schemas.ts` dan `lib/calc` + golden tests sudah di `main` (PR #8, #10); spike SSE belum. **CP-2 sebagian:** migrasi dan RPC sudah di `main` (PR #9), tetapi fungsi evaluasi dan pembuat staging bersama di `lib/agent/` belum ada, jadi jalur deterministik belum jalan di Preview.
- **CP-3 (27 Des) terlewat**: loop agen dan uji SSE di Preview belum ada. Branch `feat/agent-sse-spike` di-push 29 Des, belum ada PR. CP-4 (29 Des) tidak bisa dijalankan.
- **Jadwal baru (deklarasi Sahl, 29 Des):** CP-2 **30 Des**, CP-3 **31 Des**, CP-4 smoke test publik **2 Jan**. Rekam video 3 Jan, unggah 5 Jan, dan freeze 6 Jan 23.59 WIB tetap. Bila CP-3 masih terlewat pada 31 Des, rencana pemangkasan (Bagian 3) diajukan untuk diputuskan bersama.
- **Tugas UI Array (22–28 Des) belum dimulai.** Pemilik tampilan di atas fixtures perlu ditetapkan.
- **Handler dipindah dari Array (deklarasi Sahl, 29 Des):** syarat di Bagian 2 (UI Array belum siap pada 26 Des) terpenuhi. `decide` dan `bulk-approve` → **Sahl** (review Dzulqarnain untuk pemakaian RPC); `agent/fallback` → **Dzulqarnain** (memakai fungsi evaluasi dan pembuat staging bersama miliknya). Ini menggantikan ketentuan "ketiga handler kembali ke Dzulqarnain".
- **Provider agen: tetap Gemini** lewat `@google/genai` sesuai PRD Bagian 4 (diputuskan Sahl, 29 Des; tidak perlu revisi PRD). Branch `feat/agent-sse-spike` masih memakai OpenRouter (`AI_PROVIDER`, `OPENROUTER_*`), jadi perlu adapter Gemini sebagai provider loop agen, serta README dan `.env.example` dikembalikan ke Gemini sebelum PR.
- **Kontrak trace:** `SseEventSchema` di `lib/schemas.ts` disepakati mengikuti bentuk `{ event, data }` PRD 9.5 (29 Des). Event `summary_note_rejected` (PRD 9.2) belum ada di skema; bentuk `data`-nya perlu disepakati.

---

## 0. Hari Pertama (20–21 Des)

> Per 20 Des belum ada pekerjaan yang dimulai, jadi urutan di bawah mengikuti ketergantungan: dokumen disetujui → repo siap → akses dan kunci siap → skeleton masuk → baru semua orang bisa membuat branch.

**Semua**
- [ ] Baca `AGENTS.md`, `docs/GIT_WORKFLOW.md`, `docs/PROJECT_CONTEXT.md` Bagian 2 dan 5
- [ ] Pasang Node.js 22 (`nvm use`, versi di `.nvmrc`) dan Git; atur `git config user.name` dan `user.email`
- [ ] Nilai rahasia dibagikan lewat pengelola kata sandi atau pesan yang bisa dihapus, bukan grup chat terbuka

**Sahl**
- [x] Salin `.github/workflows/ci.yml` dan `.github/pull_request_template.md` ke folder repo
- [x] Commit inisialisasi ke `main` (README, `docs/`, `.gitignore`, `.gitattributes`, `.editorconfig`, `.nvmrc`, `.env.example`, `LICENSE`, `.github/`), lalu push
- [x] Undang Dzulqarnain dan Array sebagai collaborator (*Write*); atur squash-merge only, ruleset `main`, secret scanning (`docs/GIT_WORKFLOW.md` Bagian 3). Ruleset **setelah** commit inisialisasi

**Dzulqarnain**
- [ ] Buat proyek Supabase **dev**; undang Sahl dan Array
- [ ] Buat kunci Gemini (usulan: satu per anggota untuk lokal, satu khusus Vercel); pakai `GEMINI_MODEL=gemini-3.6-flash` (ditetapkan 20 Des, lihat T-07); nilai kunci dibagikan di luar Git

**Array**
- ~~Siapkan akun/tim Vercel; impor repo~~ — **Pindah ke Sahl (25 Des, lihat T-12).**
- [x] Skeleton Next.js dibuat sebagai **PR pertama** (21 Des): App Router, TypeScript strict, Tailwind, shadcn/ui, Recharts, Vitest, script `lint`/`typecheck`/`test`, `engines` Node 22. Selesai: PR #6 di-merge 25 Des

**Alur onboarding anggota (berurutan; Dzulqarnain dan Array mulai dari langkah 1 setelah menerima undangan)**
1. Terima undangan collaborator GitHub, lalu `git clone https://github.com/sahlsavasci/tariff-margin-sentinel.git` dan `cd tariff-margin-sentinel`.
2. `nvm use` (Node 22), lalu `git config user.name` dan `user.email`.
3. `cp .env.example .env.local`; isi nilai rahasia dari pengelola kata sandi (T-07). `GEMINI_MODEL` sudah terisi default. `.env.local` tidak pernah di-commit.
4. Setelah skeleton Next.js masuk (PR pertama Array): `npm install`, lalu `npm test` dan `npm run dev`.
5. Setelah migrasi masuk (CP-2): terapkan `supabase/migrations/` ke proyek Supabase **dev**, lalu jalankan `supabase/seed.sql`.
6. Kerja selalu di branch (`feat/<area>-<singkat>`), buka PR, minta 1 review (`docs/GIT_WORKFLOW.md`). Tidak ada push langsung ke `main`.

---

## 1. Prioritas Sekarang (20–27 Des)

- [x] **T-01 · S, D, A** — Konfirmasi PRD v1.8, Context v1.4, dan pemerataan tugas (Bagian 2) oleh ketiga anggota (Invariant 8). Tenggat internal (usulan): **20 Des**. Selesai 24 Des 2026: ketiga anggota sudah setuju.
- [x] **T-02 · S** — Bobot rubrik resmi sudah disalin dari guidebook ke PRD Bagian 13.1 (20 Des). Sahl memverifikasi sekali terhadap guidebook hal. 23–24.
- [ ] **T-03 · D, A** — SSE + Gemini di Vercel Preview, dua tahap: **spike dengan loop dummy ≤ 22 Des** (`maxDuration` 60 dtk, trace tetap tersimpan di `agent_runs` saat klien diputus, UI pulih lewat polling, AC-14), lalu **uji penuh dengan loop sungguhan ≤ 27 Des**. Status 29 Des: branch `feat/agent-sse-spike` di-push, belum ada PR dan belum diuji di Preview.
- ~~T-04~~ — **Dihapus (21 Des 2026, usulan Sahl):** tidak ada narasumber praktisi. Gambaran industri dan klausul fuel surcharge ditulis sebagai asumsi di proposal (lihat `docs/PROJECT_CONTEXT.md` Bagian 2).
- [x] **T-05 · S** — Siapkan repo sesuai `docs/GIT_WORKFLOW.md` Bagian 3 (Bagian 0 di atas). Berkas dasar sudah tersedia. Tenggat (usulan): **20–21 Des**, sebelum PR kode pertama. Selesai: ruleset `main` aktif, squash-only, hapus branch otomatis (dicek 25 Des).
- [ ] **T-06 · S** (pindah dari Array, 25 Des) — Pisahkan env Vercel Preview dan Production; Preview memakai proyek Supabase dev (`docs/GIT_WORKFLOW.md` Bagian 10). Nilai rahasia diterima lewat pengelola kata sandi: `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` dari Dzulqarnain; `CRON_SECRET`, `RATE_LIMIT_SALT` dari Array. Tenggat (usulan): **25–26 Des**.
- [ ] **T-07 · D** — Akses dan kunci siap untuk semua anggota (Supabase dev, kunci Gemini, `GEMINI_MODEL` diputuskan). Tenggat (usulan): **21 Des**.
  - **Ditetapkan (20 Des): `GEMINI_MODEL=gemini-3.6-flash`** (keluarga Flash, status Stabil per daftar model Google AI). Nilai ini hanya diubah lewat env, bukan kode. Agent eval (28 Des) memverifikasinya; bila RT-05 tidak stabil, ganti ke `gemini-3.7-flash` lewat env dan catat di grup.
  - Langganan Google Pro (aplikasi Gemini) **tidak** memberi kuota API. Kunci API dibuat terpisah di Google AI Studio. Cek batas request per menit dan per hari untuk model terpilih; bila kuota gratis kurang untuk demo publik dan rate limit, aktifkan billing di AI Studio.
- [ ] **T-08 · S** — Surat Pernyataan Orisinalitas (template resmi `ipb.link/orisinalitas-tech-league`). Data siap (nama lengkap dan NIM/NISN ketua, daftar alat AI yang dipakai, bagian proyek yang dikembangkan selama lomba) paling lambat **28 Des**; tanda tangan ketua + meterai (boleh digital) dan ekspor PDF ≤ 2 MB paling lambat **2 Jan**; nama berkas `SoftDev_<Nama Tim>_<Nama Ketua>_Orisinalitas`. Berlaku sampai Final, tidak dikumpulkan ulang. (usulan tenggat) Status 29 Des: data alat AI dan identitas Dzulqarnain serta Array diminta di grup.
- [ ] **T-09 · S** — Sampul Proposal (template resmi `ipb.link/cover-proposal-tech-league`; wajib, bagian A proposal). Isi saat proposal final, paling lambat **2 Jan**. Sampul tidak dihitung dalam batas 10 halaman isi. (usulan tenggat)
- [x] **T-10 · A** — Pada PR skeleton: hapus guard `if: hashFiles('package-lock.json') != ''` dan `--if-present` pada langkah test di `.github/workflows/ci.yml`, supaya tes yang hilang tidak lolos diam-diam. Sahl memeriksa di review PR. Tenggat (usulan): **21–22 Des**. Selesai 25 Des (PR #6; CI kini menjalankan lint, typecheck, test, build).
- [ ] **T-11 · S** — Draf Proposal Teknis (bagian B–H; bagian A = sampul, lihat T-09; bagian I = lampiran screenshot, lihat Bagian 5). Draf B–G sudah ditulis (B–C 22 Des, D–E 24 Des, B.3 dan F–G 25 Des). Sisa: diagram tiga lapisan D.1, versi `@google/genai`/Supabase di D.7, hasil M5 di F.1 (28 Des), H, I; review Dzulqarnain (C.4, D.3–D.6) dan Array (D.6, baris Array di E). Tenggat (usulan, mengikuti Rencana Harian): D–E **24 Des**, F–G **26 Des**, H (pustaka IEEE, ≤ 1 hlm) dan I (lampiran) **30 Des – 2 Jan**, PDF final **2 Jan**. Draf juga menjadi bahan poster, skrip video, dan pitch deck, jadi isinya harus sama dengan yang dibangun; dibahas bersama tim bila ada klaim teknis yang berubah.
- [ ] **T-12 · S** — Proyek Vercel (disetujui tiga anggota, 25 Des). Paket Hobby tidak bisa mengundang anggota dan impor hanya bisa dari pemilik repo, jadi Sahl memegang: impor repo, Node.js 22 di setelan proyek, env (T-06), Vercel Cron di dasbor, cek deploy Production, deployment kedua untuk final (Bagian 8). Array tetap memegang endpoint cron; `vercel.json` pindah ke Sahl (27 Des). Setelah impor: tambahkan check Vercel ke ruleset `main`, dan uji apakah PR dari Dzulqarnain atau Array mendapat Preview. Bila diblokir: percobaan Pro 14 hari (cek dampaknya terhadap masa aktif sampai 19 Jan) atau deploy lewat GitHub Actions. Tenggat: impor **25 Des**.

---

## 2. Rencana Harian (21–28 Des)

> **Pemerataan tugas (disetujui ketiganya 24 Des, lihat T-01).** Handler `decide`, `bulk-approve`, dan `agent/fallback` ada di Array; `seed.sql` dan validator `agent_note` ada di Sahl. Jika UI Array belum siap pada 26 Des, ketiga handler kembali ke Dzulqarnain. **Diterapkan 29 Des dengan penyesuaian:** `decide` dan `bulk-approve` ke Sahl, `agent/fallback` ke Dzulqarnain. Urutan membangun: jalur deterministik lebih dulu, loop Gemini di atasnya, UI di atas fixtures sejak awal.

**Sahl**
- [x] **21 Des** `supabase/seed.sql` sesuai PRD Bagian 10.1 (6 rute + konteks klien); draf system prompt. Selesai: PR #3 dan #5 di-merge
- [x] **22 Des** `lib/agent/validate-note.ts` + unit test (kata utuh, PRD Bagian 7.4; menerima "berpotensi", "terpaksa", `RT-05`; menolak "5%", "lima persen", "Rp"). Draf awal sudah ada di repo (branch `feat/agent-validate-note`); tinjau, jalankan di Node 22 lokal setelah skeleton masuk, lalu PR. Diserahkan ke Dzulqarnain paling lambat 22 Des; draf proposal bagian B–C. Selesai: PR #2 di-merge; draf B–C ditulis
- [x] **23–24 Des** Draf proposal D–E; golden values final dicocokkan dengan PRD Lampiran A (24 Des)
- [ ] **Sebelum CP-4** Skrip demo video (bergeser dari 23–24 Des)
- [x] **25 Des** `scripts/agent-eval.ts` siap (PR #7 di-merge 26 Des; dijalankan 28 Des) (baseline ×10, kasus tambahan: injeksi, tanpa besaran biaya, Preset 2 dan 3 ×3 masing-masing)
- [x] **26 Des** Review PR. Selesai 27 Des: PR #8 dan #9 di-approve; PR #10 di-approve 28 Des
- [ ] **26 Des** Baca ulang draf proposal F–G (bergeser; tambahan MCU di B.1 dan GPS di F.3 sudah dimasukkan 27 Des)
- [ ] **27 Des** Tuning system prompt bersama Dzulqarnain (menunggu loop Gemini)
- [x] **27 Des** (pindah dari Array) `lib/format.ts` + unit test; fixtures `staging-pending.json`, `agent-run-latest.json`, `agent-run-failed.json` (angka dari Lampiran A, dites); `vercel.json` (Cron `5 17 * * *` UTC). Branch `feat/ui-format-fixtures`. Selesai 29 Des: PR #11 di-approve Array dan di-merge
- [ ] **Sebelum CP-2 (30 Des)** (pindah dari Array, 29 Des) Handler `staging/[stagingId]/decide` dan `staging/bulk-approve`: Zod, hitung ulang metrik dengan `lib/calc`, panggil RPC `resolve_staging_decision` / `bulk_approve_low_risk`; tanpa rumus atau logika SQL sendiri. Menunggu Supabase dev (T-07). Review: Dzulqarnain

**Dzulqarnain**
- [x] **21–23 Des** `lib/schemas.ts` (Zod) dan `lib/calc` + golden tests hijau (seluruh baris Lampiran A.1–A.4) → **CP-1**. Selesai 28 Des: PR #8 dan #10 di-merge
- [ ] **22 Des** Spike SSE + Gemini dengan loop dummy (T-03). Branch `feat/agent-sse-spike` di-push 29 Des, belum ada PR
- [x] **23–25 Des** Migrasi 7 tabel, trigger audit (UPDATE/DELETE per baris + TRUNCATE), pencabutan privilege tulis, 4 RPC; memuat `seed.sql` dari Sahl. Selesai 28 Des: PR #9 di-merge
- [ ] **25 Des** `evaluate_route_options` + fungsi evaluasi dan pembuat staging bersama di `lib/agent/` (dipakai jalur agen **dan** fallback) → **CP-2**
- [ ] **26–27 Des** Loop Gemini (`temperature: 0`, ≤ 6 putaran, timeout 50 dtk) + SSE; `agent_runs` (trace ditulis per event), `simulations`; `create_staging_rate_proposal` dengan validasi `simulation_id`, pilihan tepat satu kali per rute, dan validator Sahl; lock simulasi (`409 SIMULATION_IN_PROGRESS`, kedaluwarsa 90 dtk)
- [ ] **27 Des** Uji penuh SSE + Gemini di Preview (T-03) → **CP-3**
- [ ] **Sebelum CP-2 (30 Des)** (pindah dari Array, 29 Des) Handler `agent/fallback`: Zod, panggil fungsi evaluasi dan pembuat staging bersama, `agent_mode = 'FALLBACK'`
- [ ] **Berjalan** Review PR handler `decide` dan `bulk-approve` dari Sahl (pemakaian RPC)

**Array**
> **27 Des:** `lib/format.ts`, fixtures staging dan run agen, dan `vercel.json` pindah ke Sahl supaya Array fokus ke UI.

- [x] **20–21 Des** Skeleton Next.js (PR) dan `fixtures/*.json` sesuai PRD Bagian 9.5. Selesai: PR #6 di-merge 25 Des (deploy Vercel pindah ke Sahl, T-12)
- [x] **28 Des** Review PR #11 (`lib/format.ts`, fixtures, `vercel.json`). Selesai: di-approve 28 Des
- [ ] **22 Des** Spike SSE bersama Dzulqarnain; mulai KPI dan tabel rute (T-06 pindah ke Sahl)
- [ ] **22–23 Des** KPI, tabel rute, panel skenario di atas fixtures (`lib/format.ts` pindah ke Sahl, 27 Des)
- [ ] **24 Des** Approval Gate + kurva laba (memakai `lib/calc` dari Dzulqarnain, tersedia 23 Des)
- [ ] **25 Des** Endpoint `routes`, `staging`, `audit-logs`, `demo/reset`, `cron/daily`; rate limit (wiring `rate_limits` + RPC `hit_rate_limit`); Vercel Cron `5 17 * * *` UTC (00.05 WIB) dengan header `CRON_SECRET` (Array menulis endpoint; `vercel.json` ditulis Sahl, 27 Des; Sahl memeriksa Cron di dasbor)
- ~~**26 Des** Handler `staging/[stagingId]/decide`, `staging/bulk-approve`, `agent/fallback`~~ — **Pindah 29 Des:** `decide` dan `bulk-approve` ke Sahl, `agent/fallback` ke Dzulqarnain.
- [ ] **27–28 Des** Sambungkan UI ke API asli (lepas dari fixtures); uji mobile 375 px

---

## 3. Titik Periksa dan Rencana Pemangkasan

| Titik | Tanggal | Lulus jika | Bila terlewat |
| :--- | :--- | :--- | :--- |
| **CP-1** | 23 Des | Skeleton live di Vercel; `lib/calc` + golden tests hijau; spike SSE selesai | Hentikan pekerjaan lain; semua membantu Dzulqarnain atau Array sampai lulus |
| **CP-2** | 30 Des (semula 25 Des) | Migrasi dan RPC di Supabase dev; jalur deterministik (evaluasi → staging → keputusan) jalan di Preview **tanpa Gemini** | Sahl menulis migrasi tabel yang mekanis dari PRD Bagian 8 (Dzulqarnain tetap memegang trigger dan RPC) |
| **CP-3** | 31 Des (semula 27 Des) | Agen end-to-end di Preview; uji penuh SSE + Gemini lulus | Terapkan pemangkasan di bawah; demo memakai fallback sebagai cadangan |
| **CP-4** | 2 Jan (semula 29 Des) | Smoke test publik: AC-01 s.d. AC-16 lulus | Hanya bug kritis; sisanya masuk "Setelah Lomba" |

**Rencana pemangkasan (usulan, belum berlaku).** Dijalankan berurutan hanya jika sebuah titik periksa terlewat, dan **hanya setelah revisi PRD disetujui ketiga anggota**:
1. Kurva laba Recharts diganti tabel perbandingan 3 opsi (tabel tetap menampilkan churn cliff).
2. Preset 2 dan 3 serta kasus agent eval tambahan dikeluarkan (M7); baseline Preset 1 tetap.
3. Halaman `/audit` menjadi daftar sederhana di halaman utama.
4. Reset otomatis harian dikeluarkan (reset manual tetap); cron keep-alive Supabase tetap ada.

**Tidak boleh dipangkas:** tool calling dengan trace yang terlihat, Approval Gate, RPC atomik dengan audit log, cek staleness, mode fallback, dan semua invarian di `AGENTS.md` Bagian 2.

---

## 4. Evaluasi dan Smoke Test (31 Des – 2 Jan)

**Sahl**
- [ ] **Setelah CP-3 (31 Des)** Agent eval baseline **≥ 9/10**; kasus tambahan **3/3**
- [ ] Ukur M5: waktu evaluasi Sentinel vs hitung manual di spreadsheet (catat untuk proposal)
- [ ] Ukur latensi 10 run Preset 1; jika p95 > 30 dtk, siapkan narasi pengisi untuk segmen trace video
- [ ] Catat selisih laba default vs pilihan agen (RT-05: Rp1.573.733/bulan) sebagai bahan proposal

**Dzulqarnain, Array**
- [ ] **D:** perbaiki temuan agent eval di loop atau system prompt, bukan rumus. **A:** perbaiki integrasi UI–API dari temuan eval; uji mobile 375 px

**Semua**
- [ ] **Smoke test publik 2 Jan (CP-4, semula 29 Des)** dari HP dan jaringan luar: AC-01 s.d. AC-16 lulus, termasuk fallback (AC-09) dan rate limit (AC-13)

---

## 5. Bug Bash dan Aset Lomba (30 Des – 3 Jan)

Aturan setelah CP-4 (2 Jan): hanya perbaikan bug dan pemenuhan acceptance criteria. Ide baru masuk **Setelah Lomba**. Aset lomba boleh dikerjakan sejak 30 Des.

**Sahl**
- [ ] 3–6 screenshot aplikasi berjalan (keterangan 1 baris)
- [ ] Video demo satu take (lihat skrip di `docs/PROJECT_CONTEXT.md` Bagian 9), direkam **3 Jan setelah merge terakhir**; harus versi yang sama dengan deployment dan repo pada batas unggah
- [ ] Proposal Teknis PDF (sampul dari template resmi, T-09)
- [ ] Poster 4:5 (1080 × 1350 px) dengan QR ke app tanpa login
- [ ] Surat Orisinalitas (T-08: tanda tangan ketua di atas meterai, deklarasi pemakaian AI)

**Dzulqarnain**
- [ ] Bug kritis saja
- [ ] Daftar dependency + lisensi (juga dipakai untuk pitch deck)
- [ ] Diagram backend untuk proposal

**Array**
- [ ] Bug kritis saja
- [ ] README final: isi `<<LIVE_URL>>` (2 tempat) dengan URL Vercel publik (nama tim dan URL repo sudah terisi); pastikan sembilan komponen wajib guidebook ada
- [ ] `.env.example` tanpa nilai rahasia ada di repo

**Rekam video:** reset demo → 1 simulasi pemanasan → reset lagi → tutup tab lain → zoom browser 110% → rekam 1080p. Jika agen gagal saat rekam, hentikan, reset, rekam ulang dari awal. **Jangan memotong video.**

---

## 6. QA dan Unggah (4–5 Jan)

- [ ] Smoke test ulang aplikasi live (5 Jan)
- [ ] Cek tautan dan penamaan berkas: `SoftDev_<Nama Tim>_<Nama Ketua>_<Proposal|Poster|Orisinalitas>`

| # | Keluaran | Cek sebelum unggah |
| :--- | :--- | :--- |
| 1 | Proposal Teknis (PDF ≤ 10 MB) | ≤ 10 hlm isi; Times New Roman 12, spasi 1,5, justify; margin kiri 4 cm, lainnya 3 cm; pustaka ≤ 1 hlm (IEEE); lampiran ≤ 5 hlm; blok kode ≤ 10 baris |
| 2 | Poster (JPG/PNG ≤ 5 MB) | 4:5, 1080 × 1350 px; QR berfungsi |
| 3 | Surat Orisinalitas (PDF ≤ 2 MB) | Template resmi, meterai, deklarasi AI |
| 4 | Repo publik GitHub | README lengkap, tanpa rahasia di riwayat commit |
| 5 | Live deployment | URL Vercel publik, tanpa login |
| 6 | Video demo | 90 detik – 3 menit, ≥ 720p, satu take, menampilkan tool calling dan titik human-in-the-loop |

- [ ] **Unggah semua berkas pada 5 Jan** (cadangan satu hari sebelum batas)

---

## 7. Code Freeze (6 Jan 2027, 23.59 WIB)

Tidak ada perubahan kode setelah batas ini. Hanya aktivitas operasional di bagian 8.

---

## 8. Operasional Pasca-Freeze dan Final (7–19 Jan, tanpa perubahan kode)

Menurut guidebook, perawatan sistem (restart, redeploy pada commit yang sama, pengisian ulang kuota atau API key, reset dan akun demo berdata dummy) dan merekam video cadangan **tidak dihitung sebagai perubahan karya**.

- [ ] **A** — Cek manual Supabase (tidak ter-pause) setiap 3 hari sampai 19 Jan; pastikan cron harian berjalan
- [ ] **S** — 6 Jan 23.59: kunci `main` (lihat `docs/GIT_WORKFLOW.md` Bagian 11); 5 Jan: beri tag `v1.0.0-preliminary` pada commit yang diunggah
- [ ] **Ketua tim** — Jika lolos: konfirmasi kehadiran paling lambat **11 Jan 23.59 WIB**; hadir di Technical Meeting **12 Jan**
- [ ] **S** (dasbor Vercel) **+ A** (uji) — Siapkan deployment kedua dengan proyek Supabase terpisah untuk demo final (kode sama, tautan tidak dipublikasikan); uji **sebelum 15 Jan**. Jika kuota tidak cukup: reset tepat sebelum sesi dan pantau trafik selama demo
- [ ] **S** — **Pitch deck** diunggah paling lambat **16 Jan 23.59 WIB**: PDF ≤ 20 MB, ≤ 15 slide di luar cover dan lampiran, memuat daftar library + lisensi dan deklarasi pemakaian AI; nama berkas `SoftDev_<Nama Tim>_<Nama Ketua>_PitchDeck`
- [ ] **Semua** — Siapkan video demo cadangan untuk hari final (video Preliminary atau rekaman baru atas versi yang sama). Waktu pemulihan live demo maksimal 2 menit sebelum beralih ke video
- [ ] **Semua** — Latihan Q&A teknis minimal 2 kali sebelum 17 Jan; semua yang berbicara harus bisa menjelaskan kode, alur fitur, arsitektur, dan logika agen secara mendalam (rumus RT-01 dan alur dari instruksi sampai audit log)
- [ ] **Semua** — Pastikan app, repo, video, dan QR poster hidup tanpa login sampai **19 Jan 23.59 WIB** (diimbau tetap aktif sampai Awarding 30 Jan)
- [ ] **Semua** — Final via Zoom, 17 Jan

---

## 9. Setelah Lomba (backlog, jangan dikerjakan sebelum freeze)

- Isolasi data per pengunjung (`workspace_id` di semua tabel)
- Hash chain antar-baris `audit_logs`
- Integrasi data biaya BBM resmi
- Pemodelan klausul fuel surcharge
- Kalibrasi elastisitas dan churn cliff dari histori volume klien
- Multi-user dengan peran (SSO) dan persetujuan tingkat direktur untuk tarif di atas batas kontrak
- Pemrosesan per kelompok rute untuk ratusan rute
- Optimasi tarif di atas batas kontrak dan penurunan tarif (di luar scope MVP)
