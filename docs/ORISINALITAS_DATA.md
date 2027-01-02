# Lembar Data Surat Pernyataan Orisinalitas (T-08)

**Pemilik:** Sahl · **Data siap:** 28 Des 2026 (usulan) · **Tanda tangan + meterai + PDF:** paling lambat 2 Jan 2027 (usulan)
**Template resmi:** `ipb.link/orisinalitas-tech-league` (wajib dipakai; lembar ini hanya bahan isian, bukan pengganti)
**Ketentuan guidebook (hal. 19):** ketua tim mengisi dan menandatangani; tanda tangan dan meterai boleh digital, disertai nama lengkap, NIM/NISN, dan tanggal; PDF maksimal 2 MB; nama berkas `SoftDev_<Nama Tim>_<Nama Ketua>_Orisinalitas`. Surat berlaku sampai Final dan tidak dikumpulkan ulang.

> Tanda `[ISI]` = belum ada datanya. Jangan mengarang isinya; tanyakan ke anggota yang bersangkutan.

## 1. Identitas

| Butir | Isi |
| :--- | :--- |
| Nama tim | Bismillah Jackpot (samakan dengan nama saat registrasi) |
| Cabang lomba | Software Development, Tech League 2026 |
| Judul karya | Tariff & Margin Sentinel |
| Ketua tim | `[ISI]` |
| NIM/NISN ketua | `[ISI]` |
| Anggota (nama di `LICENSE` repo; ejaan **belum dikonfirmasi**) | Sahl `[ISI nama lengkap]`; Dzulqarnain Abu Muhammad; Muhammad Yahya Ar Rayhan (di Git tertulis "Arrayhan") |
| NIM/NISN anggota | `[ISI]` (guidebook hanya mewajibkan milik ketua; isi bila template memintanya) |
| Tanggal tanda tangan | `[ISI]` |
| Meterai | Rp10.000, tempel atau digital, tanda tangan ketua di atasnya |

## 2. Deklarasi pemakaian AI (wajib; tanpa deklarasi: pelanggaran besar, diskualifikasi, guidebook hal. 25)

Pemakaian AI hanya sebagai alat bantu. Daftar di bawah draf awal dari kegiatan yang sudah terjadi; **setiap anggota menambah alat yang ia pakai sendiri**.

| Alat AI | Dipakai untuk | Yang menjalankan | Catatan |
| :--- | :--- | :--- | :--- |
| Claude (Anthropic) | Penyusunan dan peninjauan dokumen (PRD, panduan Git, daftar tugas), draf kode awal (validator `agent_note`, `seed.sql`, system prompt), pengecekan konsistensi, desain poster. `[SAHL PASTIKAN]` apakah juga untuk handler `decide`/`bulk-approve`, `agent-eval.ts`, review PR, proposal, dan skrip video | Sahl | Semua keluaran ditinjau dan disetujui manusia sebelum dipakai |
| Gemini API (Google) | **Bagian dari produk**: agen yang mengurai skenario dan memilih opsi saat aplikasi berjalan | Aplikasi | Bukan alat bantu pengembangan; tetap disebut agar jelas |
| `[ISI]` (mis. GitHub Copilot, ChatGPT) | `[ISI]` | `[ISI]` (Dzulqarnain / Array) | Isi hanya bila benar dipakai |

Pernyataan inti yang perlu tercakup di template: ide, rancangan, rumus, dan keputusan arsitektur ditetapkan oleh tim; AI tidak mengesahkan keputusan; seluruh data adalah data sintetis.

## 3. Karya dari proyek sebelumnya

Draf isian: *"Tidak ada. Seluruh kode dan dokumen dibuat selama periode kompetisi (7 Desember 2026 s.d. 6 Januari 2027)."* Per catatan repo, commit pertama tertanggal 20 Des 2026. **Ketua memastikan** tidak ada kode atau proyek lama yang dipakai; bila ada, tulis bagian mana dan fitur baru apa yang dibangun untuk Tech League (juga wajib di Proposal Teknis).

## 4. Pustaka dan aset pihak ketiga

Daftar library + lisensi disusun Dzulqarnain (tugas 30 Des–2 Jan) dan dilampirkan atau dirujuk. Aset dengan lisensi: shadcn/ui, Recharts, Tailwind CSS, Next.js, Zod, Vitest, `@google/genai`, Supabase client (semuanya open source; cek lisensi final saat daftar disusun).

Hasil cek `package.json` di branch `feat/ui-approval-gate` (31 Des), sebagai bahan untuk daftar Dzulqarnain:

| Lisensi | Paket |
| :--- | :--- |
| MIT | next, react, react-dom, recharts, zod, shadcn, cn, `@base-ui/react`, `@supabase/supabase-js`, tw-animate-css, tailwindcss, eslint, vitest |
| Apache-2.0 | `@google/genai`, class-variance-authority, typescript |
| ISC | lucide-react (ikon) |
| OFL-1.1 | Public Sans (font aplikasi dan poster) |

## 5. Daftar periksa sebelum mengunggah

- [ ] Memakai template resmi, bukan lembar ini
- [ ] Nama lengkap, NIM/NISN, dan tanggal terisi
- [ ] Tanda tangan ketua di atas meterai
- [ ] Deklarasi AI mencakup alat yang dipakai **semua** anggota
- [ ] PDF ≤ 2 MB, nama berkas sesuai pola, tidak diprotek kata sandi
