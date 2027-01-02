# Project Context: Tariff & Margin Sentinel

**Versi:** 1.4 · **Diperbarui:** 29 Desember 2026 · **Pasangan dokumen:** `PRD.md` v1.8 · aturan Git: `GIT_WORKFLOW.md` v1.2\
**Kompetisi:** Tech League 2026 (GDG on Campus IPB University), cabang Software Development\
**Tema:** *Agentic Era: Human-AI Collaboration in the Digital Economy*

> Baca dokumen ini dulu sebelum membuka kode. Isinya menjelaskan **kenapa** produk ini dibuat, **bagaimana** dunia bisnisnya bekerja, dan **aturan main** tim. Detail teknis (rumus, skema, API) ada di `PRD.md`.

---

## 0. TL;DR (5 Kalimat)

1. Perusahaan trucking B2B menjual jasa angkut dengan tarif per trip yang dikunci kontrak, sementara biaya solar dan tol bisa naik kapan saja.
2. Akibatnya, margin per rute bocor diam-diam, dan menaikkan tarif secara sembarangan bisa membuat klien kabur.
3. **Sentinel** adalah web app tempat agen AI (Gemini) menerjemahkan skenario biaya, membaca konteks tiap klien, lalu menyiapkan usulan tarif per rute.
4. Semua angka dihitung kode deterministik, bukan LLM, dan **tidak ada tarif yang berubah tanpa persetujuan manusia**.
5. Target: lolos 5 besar Tech League 2026 dengan demo yang stabil, jujur, dan mudah dipahami juri.

---

## 1. Jadwal Kritis & Keluaran Wajib

### 1.1 Tanggal yang Tidak Boleh Meleset

| Tanggal | Peristiwa | Implikasi |
| :--- | :--- | :--- |
| **4 Jan 2027** (semula 29 Des, lalu 2 Jan) | Smoke test publik (CP-4) | Aplikasi live di Vercel dan diuji dari HP + jaringan luar |
| **5 Jan 2027** | Target unggah tim (H-1) | Semua berkas dan tautan final |
| **6 Jan 2027, 23.59 WIB** | Batas unggah Preliminary + **code freeze** | Terlambat 1 menit = ditolak; kode tidak boleh diubah setelahnya |
| **11 Jan 2027** | Pengumuman 5 finalis | Finalis konfirmasi kehadiran paling lambat 11 Jan 23.59 WIB |
| **12 Jan 2027** | Technical Meeting finalis (Zoom) | Teknis pemaparan dan nomor urut |
| **16 Jan 2027, 23.59 WIB** | Unggah pitch deck | PDF ≤ 20 MB, ≤ 15 slide di luar cover dan lampiran; wajib memuat daftar library + lisensi dan deklarasi pemakaian AI |
| **11–19 Jan 2027** | Voting favorit | App, repo, video, QR poster **wajib hidup tanpa login** sampai 19 Jan 23.59 WIB |
| **17 Jan 2027** | Final via Zoom | 10 menit presentasi + live demo, 10 menit Q&A teknis untuk **semua anggota**, tanpa mentor. Voting publik masih berjalan, jadi demo live memakai lingkungan terpisah (Bagian 11) |

### 1.2 Enam Keluaran Preliminary

| # | Keluaran | Ketentuan Utama | PIC |
| :--- | :--- | :--- | :--- |
| 1 | Proposal Teknis (PDF, ≤ 10 MB) | ≤ 10 halaman isi; Times New Roman 12, spasi 1,5, justify; margin kiri 4 cm, lainnya 3 cm. Tidak termasuk sampul, daftar pustaka (≤ 1 halaman, IEEE), lampiran (≤ 5 halaman: 3–6 screenshot dengan keterangan 1 baris, blok kode ≤ 10 baris monospace 10 pt, diagram) | Sahl |
| 2 | Poster (JPG/PNG, ≤ 5 MB) | 4:5, 1080 × 1350 px; identitas tim, judul, arsitektur/fitur, visual UI, **QR ke app tanpa login** | Sahl |
| 3 | Surat Orisinalitas (PDF, ≤ 2 MB) | Template resmi, ditandatangani ketua di atas meterai, deklarasi pemakaian AI (Claude/Gemini/Copilot) | Sahl |
| 4 | Repo publik GitHub | README: header, fitur, tech stack, prasyarat, env vars, getting started, contoh pemakaian, akses demo, lisensi | Sahl (pengaturan repo), Array (README final), Dzulqarnain (daftar dependency + lisensi) |
| 5 | Live deployment | URL Vercel publik tanpa login | Sahl (proyek Vercel), Array (kode deployment) |
| 6 | Video demo | **90 detik–3 menit** (di luar rentang −5 poin), ≥ 720p, **satu take tanpa potongan**, memperlihatkan eksekusi agen nyata (tool calling + kueri data) dan titik human-in-the-loop. Direkam dari versi yang sama dengan deployment dan repo pada batas unggah. | Sahl |

Format nama file: `SoftDev_<Nama Tim>_<Nama Ketua>_<Proposal|Poster|Orisinalitas>`.

---

## 2. Memahami Bisnisnya (Wajib Dibaca Semua Anggota)

### 2.1 Cara Perusahaan Trucking B2B Menghasilkan Uang

Bayangkan **ojek online untuk barang pabrik**, tetapi pelanggannya tetap dan terikat kontrak.

* Perusahaan punya truk dan sopir. Kliennya pabrik, distributor, atau gudang.
* Klien dan perusahaan menandatangani **kontrak**: tarif Rp X per trip, berlaku 6–12 bulan, dan sering memuat **batas kenaikan tarif** (misalnya maksimal 5% per periode).
* Setiap trip punya **biaya variabel**: solar, tol & akses pelabuhan/kawasan, sopir & perawatan truk, dan biaya lain.
* **Untung per trip = tarif − biaya.** Untung bulanan = untung per trip × jumlah trip.

### 2.2 Contoh Nyata dengan Angka Kita (RT-01 Semarang–Surabaya)

| Kondisi | Tarif | Biaya/trip | Untung/trip | Margin | Trip/bln | Laba/bln |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Normal | 4.500.000 | 3.250.000 | 1.250.000 | 27,8% | 40 | **50,0 jt** |
| Solar +20%, tol +15%, tarif ditahan | 4.500.000 | 3.617.500 | 882.500 | 19,6% | 40 | **35,3 jt** |
| Naik penuh ke target margin (+7,2%) | 4.824.000 | 3.617.500 | 1.206.500 | 25,0% | 24,1 | **29,1 jt** |
| Naik sampai batas kontrak (+5,0%) | 4.725.000 | 3.617.500 | 1.107.500 | 23,4% | 38,4 | **42,5 jt** |

Pelajaran dari tabel ini:
* Kalau tarif ditahan, perusahaan kehilangan **14,7 jt/bulan** tanpa sadar. Inilah *silent margin erosion*.
* Kalau tarif dinaikkan penuh melewati batas kontrak, klien memindahkan sebagian besar order ke vendor lain (*churn cliff*). Laba justru lebih buruk daripada tidak berbuat apa-apa.
* Pilihan terbaik di sini adalah **naik sampai batas kontrak**, lalu membahas sisa kekurangan margin saat kontrak diperpanjang.
* Kesimpulan ini tahan terhadap asumsi churn: naik penuh baru mengalahkan batas kontrak jika penalti volume akibat melewati cap di bawah 6,5% (model memakai 36% pada RT-01). Rinciannya ada di PRD Lampiran A.5.

### 2.3 Kenapa Butuh Manusia dan Konteks

Rumus tidak tahu bahwa **klien RT-05 sedang tender ulang vendor**. Menurut rumus, tarif RT-05 cukup naik 1,47%. Menurut akal sehat bisnis, menaikkan tarif saat klien sedang membandingkan vendor bisa membuat kontrak Rp38 jt/bulan hilang. Menahan tarif hanya "mengorbankan" Rp1,57 jt/bulan. Secara hitungan, menahan tarif RT-05 sudah layak jika peluang kehilangan kontrak akibat kenaikan tarif sekitar 5,3% atau lebih (selisih Rp1,57 jt dibagi laba Rp29,87 jt). Keputusan seperti ini butuh pembacaan konteks (agen) dan tanggung jawab (manusia).

### 2.4 Siapa Pengguna Kita

**Pricing Manager di perusahaan trucking/freight menengah (20–100 armada)** yang punya puluhan rute kontrak dan masih mengelola tarif di spreadsheet.

| Segmen | Butuh Sentinel? | Alasan |
| :--- | :--- | :--- |
| Kecil (1–5 truk) | Tidak | Pemilik menghitung sendiri lewat WhatsApp |
| **Menengah (20–100 armada)** | **Ya, ini target** | Rute banyak, kontrak B2B, belum punya sistem pricing |
| Besar | Sulit ditembus | Sudah punya TMS/ERP dengan modul pricing |

Pengguna sekunder: Operations Manager (melihat dampak biaya), Direktur (menyetujui dan membaca audit), Finance (proyeksi laba).

> **Catatan validasi:** gambaran ini berdasarkan praktik umum industri dan belum divalidasi praktisi (wawancara dibatalkan 21 Des 2026 karena tidak ada narasumber). Proposal menyebutnya sebagai asumsi. Klausul **fuel surcharge** (tambahan biaya otomatis saat harga solar naik) dicatat sebagai keterbatasan dan masuk bagian pengembangan lanjutan di proposal.

---

## 3. Posisi Produk

**Kalimat pitch:**

> *Sentinel membantu Pricing Manager di perusahaan logistik menengah menjaga margin per rute saat biaya operasional naik, tanpa kehilangan klien kontrak dan tanpa menyerahkan keputusan tarif sepenuhnya kepada AI.*

**Pembeda utama:**

1. **Angka tidak pernah dari LLM.** Semua angka berasal dari modul TypeScript dengan golden tests.
2. **Agen membaca konteks, bukan sekadar menghitung.** Agen bisa mengoreksi rekomendasi default berdasarkan catatan hubungan klien, dan koreksi itu otomatis memaksa tinjauan manusia.
3. **Governance dibangun di arsitektur.** Agen tidak punya tool untuk mengesahkan apa pun, dan audit log tidak bisa diubah oleh aplikasi (trigger + pencabutan privilege tulis).

---

## 4. Arsitektur dalam Satu Gambar

```mermaid
flowchart LR
    M[Manajer] -->|instruksi bahasa alami| UI[Next.js UI]
    UI -->|SSE| SIM["/api/agent/simulate"]
    SIM --> G[Gemini loop]
    G -->|tool 1| T1[get_route_cost_data]
    G -->|tool 2| T2[evaluate_route_options]
    G -->|tool 3| T3[create_staging_rate_proposal]
    T2 --> CALC[lib/calc deterministik]
    UI -.->|Gemini gagal| FB["/api/agent/fallback"]
    FB --> CALC
    T1 & T2 & T3 --> DB[(Supabase Postgres)]
    SIM -.->|trace per event| RUNS[(agent_runs)]
    UI -.->|polling jika SSE putus| RUNS
    UI -->|Approve / Adjust / Reject| DEC["/api/staging/:id/decide"]
    DEC --> CALC
    DEC -->|RPC atomik| DB
    DB --> AUD[(audit_logs immutable)]
```

**Alur singkat:** instruksi → rencana agen → 3 tool call → staging `PENDING_APPROVAL` → manusia memutuskan → RPC atomik → tarif aktif + audit log. Jika Gemini gagal, jalur fallback menghitung default yang sama tanpa agen.

---

## 5. Invariant: Aturan yang Tidak Boleh Dilanggar

Berlaku untuk semua kode, termasuk kode yang ditulis dengan bantuan AI coding assistant. Jika ragu, PR ditolak.

1. **LLM tidak pernah menghasilkan angka yang disimpan.** Angka hanya berasal dari `lib/calc` dan tabel `simulations`.
2. **Hanya 3 tool yang dideklarasikan ke Gemini.** Tidak ada tool yang menulis ke `routes` atau `audit_logs`.
3. **Satu sumber rumus.** Server dan pratinjau Adjust di client mengimpor `lib/calc` yang sama. Tidak boleh ada salinan rumus di tempat lain.
4. **Uang = integer Rupiah. Persen = basis poin integer.** Tidak ada perbandingan persen dengan float.
5. **Perubahan tarif hanya lewat RPC** `resolve_staging_decision` atau `bulk_approve_low_risk`, dan selalu menulis audit log dalam transaksi yang sama. Role aplikasi tidak punya privilege tulis langsung ke `routes` dan `audit_logs`.
6. **`audit_logs` tidak pernah di-update atau dihapus**, termasuk saat reset demo. Dijaga trigger (termasuk untuk `TRUNCATE`) dan pencabutan privilege; pemilik database tetap bisa menonaktifkan trigger, dan batas ini disebutkan jujur saat Q&A.
7. **Secret hanya di server.** Tidak ada `NEXT_PUBLIC_` untuk kunci Supabase atau Gemini.
8. **Kontrak JSON dan skema tabel hanya berubah lewat revisi PRD** yang disetujui ketiga anggota.

---

## 6. Struktur Repo (Usulan)

```
/app
  page.tsx                      # dashboard utama
  audit/page.tsx                # riwayat keputusan
  api/
    routes/route.ts             # Sahl
    agent/simulate/route.ts     # Dzulqarnain (SSE)
    agent/fallback/route.ts     # Dzulqarnain (dari Array, 29 Des; memanggil fungsi bersama)
    agent-runs/latest/route.ts  # Dzulqarnain
    staging/route.ts            # Sahl
    staging/bulk-approve/route.ts       # Sahl (dari Array, 29 Des; RPC SQL: Dzulqarnain)
    staging/[stagingId]/decide/route.ts # Sahl (dari Array, 29 Des; RPC SQL: Dzulqarnain)
    audit-logs/route.ts         # Sahl
    demo/reset/route.ts         # Sahl
    cron/daily/route.ts         # Sahl
/components                     # Array (shadcn/ui + komponen fitur)
/lib
  calc/                         # Dzulqarnain: rumus murni + golden tests
  schemas.ts                    # Dzulqarnain: Zod, sumber tipe tunggal
  agent/                        # Dzulqarnain: loop, tools, system-prompt.ts, evaluasi + pembuat staging bersama
    validate-note.ts            # Sahl: validator agent_note + unit test
  db/                           # Dzulqarnain: client Supabase server-only
  format.ts                     # Sahl (dari Array, 27 Des): format Rupiah & persen id-ID
/supabase
  migrations/                   # Dzulqarnain: tabel, trigger, RPC
  seed.sql                      # Sahl (nilai dari PRD Bagian 10)
/scripts/agent-eval.ts          # Sahl & Dzulqarnain
/fixtures/*.json                # Array (routes.json), Sahl (staging, run agen): contoh response sesuai PRD
/docs                           # PRD.md · PROJECT_CONTEXT.md · GIT_WORKFLOW.md
/.github                        # workflows/ci.yml · pull_request_template.md
TASKS.md · README.md · AGENTS.md · .env.example · LICENSE
```

---

## 7. Peran & Kepemilikan

| Anggota | Peran | Memiliki | Wajib Bisa Menjelaskan Saat Q&A |
| :--- | :--- | :--- | :--- |
| **Sahl** | Product Lead | PRD, golden values, `seed.sql`, validator `agent_note` + unit test, system prompt (bersama), agent eval, semua aset lomba, video, proyek Vercel (impor, env, Cron di dasbor), `lib/format.ts`, fixtures staging dan run agen, `vercel.json`, handler decide/bulk-approve (29 Des) | Masalah bisnis, persona, rumus & kebijakan default, alasan override RT-05, sensitivitas churn cliff |
| **Dzulqarnain** | AI Agent & Core Backend | `lib/calc`, `lib/agent` (loop, tool, fungsi bersama), `lib/schemas.ts`, migrasi & SQL RPC, endpoint simulate, handler fallback (29 Des) | Loop agen, kenapa LLM tidak memegang angka, transaksi atomik, staleness, pembatasan privilege database |
| **Array** | Frontend & Deployment | UI, endpoint pendukung, endpoint cron, rate limit wiring | Alur UI Approval Gate, kurva laba, deployment, keamanan publik |

**Semua anggota** wajib bisa menjelaskan rumus RT-01 dan alur dari instruksi sampai audit log. Latihan Q&A dilakukan minimal 2 kali sebelum 17 Jan.

---

## 8. Aturan Kerja Tim

### 8.1 Git & Review

Aturan lengkap ada di **`docs/GIT_WORKFLOW.md`**. Ringkasan:

* GitHub Flow dengan **squash merge**. Branch: `feat/<area>-<singkat>`, `fix/<singkat>`, `docs/<singkat>`, `chore/<area>-<singkat>`. Tidak boleh push langsung ke `main`.
* Pesan commit dan judul PR memakai Conventional Commits (`feat(calc): ...`, `fix(api): ...`), Bahasa Indonesia atau Inggris, konsisten per orang.
* Setiap PR satu tujuan, di-review minimal 1 anggota lain, lolos CI (lint, `tsc`, `vitest`), dan mendapat Vercel Preview otomatis. Perubahan `PRD.md` dan `PROJECT_CONTEXT.md` disetujui **kedua** anggota lain.
* PR yang menyentuh `lib/calc` wajib lulus `vitest`; golden values tidak diubah demi meluluskan tes.
* Setelah smoke test publik (CP-4, 4 Jan) hanya perbaikan bug dan pemenuhan AC; `main` dikunci setelah 6 Jan 23.59 WIB.

### 8.2 Definition of Done

Sebuah tugas selesai jika:
1. Memenuhi acceptance criteria terkait di PRD Bagian 12.
2. Lolos review PR dan build Vercel Preview.
3. Diuji di desktop **dan** viewport 375 px (untuk UI).
4. Tidak melanggar invariant di Bagian 5.

### 8.3 Environment Variables

| Variabel | Lokasi | Pemilik |
| :--- | :--- | :--- |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | `.env.local` + Vercel | Dzulqarnain |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | `.env.local` + Vercel | Dzulqarnain |
| `CRON_SECRET` | Vercel | Array |
| `RATE_LIMIT_SALT` | `.env.local` + Vercel (rate limit juga berjalan di lokal) | Array |

Semua nilai di Vercel diisi oleh **Sahl** (pemilik proyek Vercel, 25 Des). Pemilik nilai di tabel mengirimkannya ke Sahl lewat pengelola kata sandi.

`.env.example` (tanpa nilai) wajib ada di repo. `.env.local` tidak pernah di-commit.

**Kunci Gemini (usulan):** satu kunci per anggota untuk pengembangan lokal, plus satu kunci khusus Vercel (Preview dan Production) yang diisi Sahl di Vercel, agar kuota lokal tidak menghabiskan kuota demo publik. Nilai rahasia tidak dibagikan lewat grup chat terbuka. **Runtime:** Node.js 22 (`.nvmrc`).

### 8.4 Komunikasi

* Sinkronisasi singkat setiap hari (chat): kemarin, hari ini, hambatan.
* Hambatan > 4 jam langsung diangkat ke grup.
* Perubahan kontrak API/skema: usulkan di grup, ubah PRD, baru ubah kode.
* `TASKS.md` adalah satu-satunya daftar tugas aktif.

---

## 9. Skrip Video Demo (Target ±2 Menit 40 Detik, Satu Take)

**Persiapan sebelum rekam:** rekam setelah merge terakhir (video harus memakai versi yang sama dengan deployment dan repo pada batas unggah), reset demo, jalankan 1 simulasi pemanasan lalu reset lagi, tutup tab lain, zoom browser 110%, rekam 1080p. Ukur latensi 10 run Preset 1; jika p95 melewati 30 detik, siapkan narasi pengisi untuk segmen trace dan jangan memotong video.

| Waktu | Layar | Narasi Inti |
| :--- | :--- | :--- |
| 0:00–0:15 | Dashboard KPI | Masalah: biaya naik, margin 6 rute bocor diam-diam |
| 0:15–0:30 | Klik Preset 1 | Manajer memberi instruksi dalam bahasa biasa |
| 0:30–1:00 | Trace berjalan | Agen menyusun rencana, lalu memanggil 3 tool; angka dari mesin deterministik |
| 1:00–1:20 | Ringkasan + Approval Gate | 2 rute aman, 4 perlu tinjauan |
| 1:20–1:35 | Approve Semua Low-Risk | Rute aman disahkan sekaligus |
| 1:35–2:00 | Kartu RT-05 | Agen membaca catatan klien yang sedang tender, menahan tarif, dan menyerahkan keputusan ke manusia |
| 2:00–2:25 | Kartu RT-01 → Adjust | Kurva memperlihatkan churn cliff; manajer menyesuaikan tarif dengan catatan |
| 2:25–2:40 | Halaman Audit | Setiap keputusan tercatat permanen, lengkap dengan opsi default dan catatan agen |

**Rencana cadangan:** jika agen gagal saat merekam, hentikan, reset, rekam ulang dari awal. Jangan memotong video.

---

## 10. Persiapan Q&A Juri

| Pertanyaan yang Mungkin Muncul | Jawaban Inti |
| :--- | :--- |
| Kenapa tidak pakai Excel saja? | Excel tidak punya gerbang persetujuan, jejak audit yang dilindungi trigger dan privilege, atau pembacaan konteks klien. Rumus Excel juga rawan salah saat rute bertambah. |
| Kenapa butuh agen, bukan script? | Tanpa LLM, sistem hanya bisa menjalankan kebijakan default (itu mode fallback kami). Agen menerjemahkan bahasa alami, membaca konteks klien seperti tender RT-05, dan menulis catatan negosiasi. |
| Bagaimana mencegah AI halusinasi angka? | LLM tidak pernah mengirim angka. Tool hanya menerima pilihan opsi; angka diambil dari `simulations`. Teks agen divalidasi agar tidak memuat digit, tanda persen, atau kata seperti "persen" dan "rupiah". |
| Bagaimana kalau agen salah memilih? | Setiap override otomatis menjadi HIGH_RISK dan wajib ditinjau manusia. Agen tidak bisa mengesahkan apa pun. |
| Dari mana angka elastisitas dan churn cliff? | Data sintetis untuk demo; asumsinya kami ungkapkan terbuka. Di produksi, nilai ini dikalibrasi dari histori volume klien. |
| Bagaimana kalau dua orang menyetujui bersamaan? | RPC mengunci baris dan mengecek staleness. Keputusan yang datang dari data lama ditandai `SUPERSEDED`. |
| Apa yang terjadi kalau Gemini down saat juri mencoba? | Ada mode fallback deterministik yang tetap menghasilkan usulan dan menahan semuanya di Approval Gate. |
| Bagaimana skalanya untuk ratusan rute? | Kalkulasi murni dan cepat; agen hanya membaca ringkasan. Batasnya ada di panjang konteks model, yang bisa diatasi dengan pemrosesan per kelompok rute. |
| Apa yang akan dibangun berikutnya? | Integrasi data biaya BBM resmi, klausul fuel surcharge, kalibrasi elastisitas dari histori, isolasi data per pengunjung, hash chain antar-baris audit log, dan multi-user dengan peran. |
| Apakah rekomendasinya bergantung pada asumsi churn yang kalian buat sendiri? | Tidak sepenuhnya. Naik penuh baru unggul dari batas kontrak jika penalti volume di bawah 6,5%, sedangkan model memakai 36% pada RT-01. Sensitivitasnya ada di PRD Lampiran A.5. |
| Tanpa login, siapa yang menyetujui? | Nama penyetuju wajib diisi (3–100 karakter) dan tercatat di audit. Untuk produksi: SSO dengan peran, serta persetujuan tingkat direktur untuk tarif di atas batas kontrak. |
| Apakah audit log benar-benar tidak bisa diubah? | Aplikasi tidak bisa mengubah atau menghapusnya: trigger menolak UPDATE, DELETE, dan TRUNCATE, dan privilege tulis dicabut dari role aplikasi. Pemilik database masih bisa menonaktifkan trigger; untuk produksi ditambah hash chain antar-baris. |
| Kenapa menahan tarif RT-05 padahal laba model lebih rendah? | Selisihnya Rp1,57 jt/bulan. Menahan sudah layak jika peluang kehilangan kontrak akibat kenaikan tarif sekitar 5,3% atau lebih. |

---

## 11. Risiko Utama & Mitigasi

| Risiko | Dampak | Mitigasi | PIC |
| :--- | :--- | :--- | :--- |
| Kuota Gemini habis saat voting/final | Demo gagal | Rate limit, lock simulasi, mode fallback | Dzulqarnain |
| Supabase free tier ter-pause | App mati setelah code freeze | Cron harian + cek manual tiap 3 hari sampai 19 Jan | Array |
| Pilihan agen tidak konsisten | Video gagal | `temperature: 0`, agent eval ≥ 9/10, perbaiki prompt/catatan | Sahl & Dzulqarnain |
| Validator menolak catatan agen secara keliru (mis. pencocokan potongan kata) | Catatan override RT-05 diganti kalimat netral di video | Pencocokan kata utuh, unit test validator, agent eval memeriksa `agent_note_rejected = false` (PRD 7.4 dan 10.3) | Dzulqarnain & Sahl |
| Seluruh pekerjaan baru dimulai 20 Des (jadwal awal 12–19 Des tidak berjalan) | Fondasi dan integrasi harus muat dalam 9 hari; terlambat berarti tidak sempat smoke test | Jalur deterministik dibangun lebih dulu (juga menjadi fallback), UI di atas fixtures sejak 21 Des, empat titik periksa (CP-1 s.d. CP-4) dan rencana pemangkasan di `TASKS.md` Bagian 3 | Semua |
| Integrasi SSE + Gemini bermasalah di Vercel (libur akhir tahun) | Trace putus atau run terhenti saat demo | Spike dengan loop dummy di Preview paling lambat 22 Des (termasuk `maxDuration`), uji penuh paling lambat 27 Des | Array & Dzulqarnain |
| Dzulqarnain jadi bottleneck | Jadwal mundur | Endpoint pendukung serta handler decide/bulk-approve/fallback dipegang Array; Sahl memegang `seed.sql` dan validator `agent_note`. Titik periksa 26 Des: bila UI Array belum siap, handler pindah. Diterapkan 29 Des: decide dan bulk-approve ke Sahl, fallback ke Dzulqarnain | Semua |
| Juri saling bertabrakan memakai state bersama | Draf berubah tiba-tiba | `SUPERSEDED` + pesan jelas di UI + reset harian | Array |
| Pengunjung publik mengganggu live demo final (17 Jan, voting masih berjalan) | Draf berubah atau reset di tengah presentasi | Deployment kedua dengan proyek Supabase terpisah khusus demo final (tautan tidak dipublikasikan), diuji sebelum 15 Jan; bila kuota proyek gratis tidak cukup, jalankan reset tepat sebelum sesi dan pantau trafik selama demo | Sahl (proyek Vercel) & Array (uji) |
| Rahasia (API key) atau state demo tercampur karena Preview memakai database Production | Kunci bocor di repo publik atau demo publik berubah saat pengujian | Secret scanning + push protection, `.env.example` saja yang di-commit, env Preview dipisah dengan Supabase dev, prosedur rotasi di `GIT_WORKFLOW.md` Bagian 9–10 | Sahl & Array |
| Bug setelah code freeze | Tidak bisa diperbaiki | Bug bash setelah CP-4 (4–5 Jan), smoke test ulang 5 Jan | Semua |

---

## 12. Glosarium

| Istilah | Arti |
| :--- | :--- |
| **Tarif per trip** | Harga yang dibayar klien untuk satu kali pengiriman di satu rute |
| **Gross margin** | (Tarif − biaya per trip) ÷ tarif |
| **Margin minimum** | Batas bawah margin yang dianggap sehat untuk rute tersebut |
| **Cost shock** | Kenaikan mendadak komponen biaya (misalnya solar +20%) |
| **Margin tertekan** | Margin setelah biaya naik tetapi tarif belum berubah |
| **Contract cap** | Batas maksimum kenaikan tarif yang diizinkan kontrak |
| **Elastisitas harga** | Seberapa besar volume trip turun saat tarif naik (nilai negatif) |
| **Churn cliff** | Penurunan volume tajam saat kenaikan tarif melewati batas kontrak |
| **FULL_RECOVERY** | Opsi tarif terkecil yang memulihkan margin minimum |
| **CONTRACT_CAPPED** | Opsi tarif tertinggi yang masih dalam batas kontrak |
| **HOLD_CURRENT** | Opsi mempertahankan tarif lama |
| **Kebijakan default** | Aturan deterministik pemilih opsi: kenaikan terkecil yang memulihkan margin tanpa melanggar kontrak |
| **Override** | Agen memilih opsi selain default berdasarkan konteks klien; otomatis HIGH_RISK |
| **Staging** | Draf usulan tarif yang belum berlaku |
| **Approval Gate** | Titik di mana manusia wajib menyetujui, menyesuaikan, atau menolak |
| **SUPERSEDED** | Draf kedaluwarsa karena sudah ada batch baru atau tarif aktif berubah |
| **Basis poin (bp)** | 1/100 persen; 500 bp = 5,00% |
| **Golden values** | Angka acuan yang sudah diverifikasi dan dipakai sebagai test case |

---

## 13. Prinsip Ruang Lingkup

Proyek ini sengaja ramping (*lean MVP*) agar selesai tepat waktu tanpa mengorbankan jadwal belajar harian anggota tim. Setiap ide fitur baru setelah 4 Januari (smoke test publik, CP-4; semula 29 Desember) masuk ke daftar "Setelah Lomba" di `TASKS.md`, kecuali memperbaiki bug atau memenuhi acceptance criteria.

**Hierarki sumber kebenaran:** `PRD.md` > `PROJECT_CONTEXT.md` > `TASKS.md` > percakapan chat.
