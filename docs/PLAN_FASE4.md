# Rencana Fase 4: UI Array yang Tidak Menunggu API

Disusun 29 Des 2026 di atas `main` @ 387542f. Data masih dari `fixtures/`;
belum ada panggilan ke server.

## Hasil preflight

- **Node:** 22.24.0.
- **PR #11:** sudah merge 29 Des. `lib/format.ts` dan `fixtures/staging-pending.json`
  ada di `main`.
- **Export `lib/format.ts`:** `formatRupiah`, `formatRupiahCompact`,
  `formatPercent`, `formatSignedPercent`, `formatBp`, `formatSignedBp`,
  `formatTrips`, `parseRupiahInput`, `formatDateTime`, `formatDurationMs`.
  Belum ada `formatInteger`.
- **Akses database:** `lib/db/` dan `@supabase/supabase-js` belum ada di `main`
  (baru ada di branch `feat/agent-sse-spike`, belum PR). Endpoint baca menunggu.
- **Kunci lokal:** `.env.local` belum ada.
- **Fixture staging:** semua field yang dipakai Approval Gate ada di keenam rute.
- **Konflik rebase:** hanya `lib/format.ts`.

## Temuan yang memengaruhi test

- Trace di fixture berbentuk `{ event, data }` (PRD 9.5), sedangkan
  `SseEventSchema` di `main` masih datar. Semua event lolos setelah `data`
  diratakan.
- Pada RT-01 di Rp4.770.000, laba dari trip mentah dan trip yang dibulatkan
  sama-sama Rp30.721.040. Bedanya baru terlihat di Rp4.824.000: Rp29.107.343
  (trip mentah, PRD A.2) dan Rp29.107.295 (trip dibulatkan).

## Urutan PR

Setiap branch dibuat dari branch sebelumnya dan di-merge berurutan.

| PR | Branch | Isi |
|---|---|---|
| A | `feat/ui-dashboard-fixtures` | KPI, tabel rute, panel skenario |
| C | `feat/ui-approval-gate` | Approval Gate, kurva laba, pratinjau Adjust |
| B | `feat/ui-agent-trace` | Panel jejak agen |
| D | `feat/ui-audit-page` | Halaman `/audit` |
