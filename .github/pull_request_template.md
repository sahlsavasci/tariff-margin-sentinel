## Ringkasan
<!-- Apa yang berubah dan kenapa (1–3 kalimat). -->

## Terkait
<!-- Tugas: T-xx (TASKS.md) · AC: AC-xx (PRD Bagian 12) -->

## Cara menguji
<!-- Langkah singkat. Sertakan tautan Vercel Preview dan screenshot untuk perubahan UI. -->

## Checklist
- [ ] Judul PR mengikuti Conventional Commits
- [ ] Tidak melanggar invariant (AGENTS.md Bagian 2); tidak ada salinan rumus di luar `lib/calc`
- [ ] `npm test` lulus (wajib bila menyentuh `lib/calc`)
- [ ] UI diuji di desktop dan 375 px (bila menyentuh UI)
- [ ] Tidak ada secret atau `.env*` di diff (kecuali `.env.example`)
- [ ] Kontrak JSON dan skema tidak berubah (atau PRD sudah direvisi dan disetujui)
- [ ] Bantuan AI dicatat (alat dan bagian yang dibantu): ______
