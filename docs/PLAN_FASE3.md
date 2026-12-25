# Rencana Fase 3: Format Angka, KPI, Tabel Rute, Panel Skenario

Branch: `feat/ui-dashboard-fixtures` dari `main` @ 73955b7. Disusun 25 Des 2026.
Data masih dari `fixtures/routes.json`; belum ada panggilan ke server.

## Hasil preflight

- **Node:** 22.24.0. Suite awal hijau: lint, typecheck, 36 test, build.
- **lib/schemas.ts:** belum ada di `main`. Tipe data rute diturunkan sementara
  dari fixture di `components/dashboard/data.ts`, dan validasi instruksi di
  panel skenario (D2) menunggu PR `lib/schemas.ts`.
- **Format Rupiah bawaan Intl:** `Rp`, lalu spasi tak terputus (U+00A0), lalu
  `4.725.000`. Tidak cocok dengan `Rp4.725.000` di AGENTS.md Bagian 4, jadi
  `formatRupiah` memakai `Rp` + format angka biasa (`4.725.000`).
- **Test komponen:** Vitest 5 menjalankan `*.test.tsx` dan `renderToStaticMarkup`
  tanpa paket tambahan. Hanya `include` di `vitest.config.ts` yang berubah.

## Berkas

- A: `lib/format.ts`
- B: `components/dashboard/data.ts`
- C: `components/dashboard/kpi-cards.tsx`, `components/dashboard/route-table.tsx`
- D: `components/dashboard/presets.ts`, `components/dashboard/scenario-panel.tsx`
- E: `app/page.tsx`
- Test: `tests/{format,no-adhoc-format,presets,data}.test.ts`,
  `tests/{kpi,route-table,scenario-panel}.test.tsx`, `tests/source-files.ts`
