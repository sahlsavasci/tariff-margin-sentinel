# GIT_WORKFLOW.md — Aturan Kerja Git Tim Sentinel

**Versi:** 1.2 · **Diperbarui:** 20 Desember 2026
**Berlaku untuk:** Sahl, Dzulqarnain, Array, dan semua AI coding assistant yang bekerja di repositori ini
**Kedudukan:** menjabarkan `PROJECT_CONTEXT.md` Bagian 8.1. Untuk urusan Git dokumen ini yang dipakai; bila bertentangan dengan `PRD.md` atau `PROJECT_CONTEXT.md`, keduanya yang berlaku.

> **Tujuan:** `main` selalu bisa di-build dan di-deploy, setiap perubahan mudah dilacak dan dibatalkan, dan riwayat repo publik ini rapi saat dibuka juri. Tim kecil dan waktu singkat, jadi aturannya sengaja ringkas: GitHub Flow + squash merge.

---

## 1. Prinsip

1. **`main` = yang live di Vercel.** Harus selalu lolos build dan tes.
2. **Tidak ada commit langsung ke `main`**, kecuali commit inisialisasi repo (Bagian 3). Semua perubahan lewat pull request (PR).
3. **Satu branch = satu tujuan = satu PR kecil.** Umur branch maksimal sekitar 2 hari.
4. **Satu PR = satu commit di `main`** (squash merge). Membatalkan fitur cukup satu `git revert`.
5. **Tidak ada pengecualian review.** Tidak ada yang menggabungkan PR-nya sendiri tanpa persetujuan anggota lain.
6. **Kode yang ditulis AI tetap tanggung jawab penulis PR.** Baca dan pahami sebelum membuka PR.

## 2. Model Kerja

```mermaid
flowchart LR
    M0[main] --> B["feat/ui-approval-gate"]
    B -->|push + buka PR| PR{{"PR: CI + Vercel Preview + 1 review"}}
    PR -->|squash merge| M1["main: 1 commit baru"]
    M1 -->|deploy otomatis| V[Vercel Production]
```

| Keputusan | Pilihan | Alasan |
| :--- | :--- | :--- |
| Cara menggabungkan PR | **Squash merge** (bukan `merge --no-ff` atau rebase merge) | Riwayat `main` lurus, satu PR satu commit, revert cukup `git revert <sha>` tanpa `-m 1`. Commit antara ("wip", "oops") tidak mengotori `main`. |
| Memperbarui branch dari `main` | **`git rebase origin/main`** (branch milik sendiri) | Branch selalu berdiri di atas `main` terbaru tanpa merge commit. |
| Konsekuensi | Commit kecil di branch tidak tampil di `main` | Karena itu PR harus kecil dan satu tujuan; rincian tetap terlihat di halaman PR. |

---

## 3. Pengaturan Repositori (sekali, oleh Sahl sebagai pemilik repo)

1. **Commit inisialisasi langsung ke `main`** (satu-satunya pengecualian): README, `docs/`, `.gitignore`, `.gitattributes`, `.editorconfig`, `.nvmrc`, `.env.example`, `LICENSE`, `.github/`. Lakukan sebelum ruleset diaktifkan.
   * `.gitignore` wajib memuat `.env*`, `node_modules`, `.next`, `.vercel`, dan **mengecualikan** `.env.example` (`!.env.example`). Template Next.js umumnya mengabaikan semua `.env*`, sehingga `.env.example` ikut terabaikan bila negasi ini lupa.
2. **Tambahkan Dzulqarnain dan Array sebagai collaborator** dengan peran *Write*.
3. **Settings → General → Pull Requests:** izinkan hanya **Squash merging** (matikan *merge commit* dan *rebase merge*), aktifkan *Automatically delete head branches*.
4. **Settings → Rules → Rulesets** (atau *Branch protection rules*) untuk `main`:

| Aturan | Nilai |
| :--- | :--- |
| Require a pull request before merging | Ya; **1 approval**; *dismiss stale approvals* saat ada commit baru; *require conversation resolution* |
| Require status checks to pass | `ci` (GitHub Actions) **dan** check Vercel; *branch harus up to date* sebelum merge |
| Block force pushes | Ya |
| Restrict deletions | Ya |
| Require linear history | Ya |
| Bypass list | **Kosong** (termasuk pemilik repo) |

5. **Settings → Code security:** aktifkan *Secret scanning* dan *Push protection*. Matikan PR otomatis Dependabot (*version updates*) agar tidak muncul PR tak terduga menjelang freeze; *security alerts* boleh tetap menyala.
6. **Label:** `bug`, `hotfix`, `ac`, `docs`.
7. Salin Lampiran A ke `.github/workflows/ci.yml` dan Lampiran B ke `.github/pull_request_template.md`.

---

## 4. Penamaan

### 4.1 Branch

Format: `<tipe>/<area>-<singkat>`, huruf kecil, kata dipisah tanda hubung.

| Tipe | Dipakai untuk | Contoh |
| :--- | :--- | :--- |
| `feat/` | Fitur atau tugas baru | `feat/calc-churn-cliff`, `feat/ui-approval-gate` |
| `fix/` | Perbaikan bug | `fix/api-stale-409` |
| `docs/` | Dokumen saja | `docs/prd-agent-note-rules` |
| `chore/` | Konfigurasi, dependency, CI | `chore/deploy-ci-workflow` |

`area` mengikuti struktur repo: `calc`, `agent`, `db`, `api`, `ui`, `deploy`, `eval`, `docs`. Untuk `fix/` dan `docs/`, area boleh dihilangkan.

### 4.2 Pesan commit dan judul PR (Conventional Commits)

Format: `<tipe>(<scope>): <deskripsi singkat>`

| Tipe | Arti | Contoh |
| :--- | :--- | :--- |
| `feat` | Fitur baru | `feat(calc): hitung tiga opsi tarif per rute` |
| `fix` | Perbaikan bug | `fix(api): kembalikan 409 STALE saat tarif aktif berubah` |
| `docs` | Dokumen | `docs(prd): tambah aturan kata utuh pada validasi agent_note` |
| `test` | Tes | `test(calc): golden values RT-01 sampai RT-06` |
| `refactor` | Ubah struktur tanpa ubah perilaku | `refactor(agent): pisahkan pembuat staging dari loop` |
| `style` | Kosmetik UI atau format | `style(ui): rapikan padding kartu HIGH_RISK` |
| `chore` | Config, dependency, CI | `chore(deploy): tambah workflow ci` |

* Scope = area di atas. Deskripsi singkat (≤ 72 karakter), tanpa titik di akhir.
* Bahasa Indonesia atau Inggris, **konsisten per orang**.
* **Judul PR memakai format yang sama**, karena judul itulah yang menjadi commit di `main` saat squash merge.
* **Dilarang:** `update`, `fix bug`, `wip`, `lanjut ngerjain`, `final`, `asdf`.

---

## 5. Alur Harian

```bash
# 1. Mulai dari main terbaru
git switch main
git pull --ff-only origin main
git switch -c feat/ui-approval-gate

# 2. Kerjakan, commit kecil dan sering
git status                          # periksa file yang akan masuk
git add <file>                      # jangan `git add .` tanpa memeriksa status
git commit -m "feat(ui): tampilkan kartu HIGH_RISK dengan ikon dan label"

# 3. Push dan buka PR (jadikan draft bila belum siap)
git push -u origin feat/ui-approval-gate

# 4. Bila main sudah bergerak, perbarui branch milik sendiri
git fetch origin
git rebase origin/main
git push --force-with-lease         # hanya di branch sendiri

# 5. Setelah PR di-squash merge
git switch main
git pull --ff-only origin main
git branch -d feat/ui-approval-gate
```

Aturan tambahan:
* `git push --force-with-lease` **hanya** di branch fitur milik sendiri. **Tidak pernah** ke `main`, dan tidak pernah `--force` mentah.
* Jangan menjalankan `git rebase` saat `git status` belum bersih (commit atau `git stash` dulu).
* Satu branch dikerjakan satu orang. Bila terpaksa berdua, pakai `git merge origin/main` (bukan rebase) dan koordinasikan di grup.

---

## 6. Pull Request dan Review

### 6.1 Aturan PR

* **Ukuran:** satu tujuan, target < ±400 baris diff (tidak dihitung lockfile, `seed.sql`, dan berkas hasil generate). PR yang lebih besar dipecah.
* **Draft dulu** bila ingin umpan balik awal. Ubah ke *Ready for review* hanya saat CI hijau.
* **Deskripsi** memakai template (Lampiran B): ringkasan, tugas atau AC terkait, cara uji (tautan Vercel Preview), screenshot untuk UI, checklist.
* **Sebutkan bantuan AI** (alat dan bagian yang dibantu) di deskripsi. Catatan ini menjadi bahan deklarasi pada Surat Orisinalitas.

### 6.2 Siapa mereview apa

| Area atau berkas | Penulis lazim | Reviewer utama | Tambahan |
| :--- | :--- | :--- | :--- |
| `lib/calc/`, `lib/schemas.ts`, `lib/agent/` (kecuali `validate-note.ts`), `lib/db/`, `supabase/migrations/`, `app/api/agent/simulate/` | Dzulqarnain | Array | **Sahl wajib** bila menyentuh golden values atau `system-prompt.ts` |
| `lib/agent/validate-note.ts` (+ tes), `supabase/seed.sql`, `scripts/agent-eval.ts` | Sahl | Dzulqarnain | Nilai `seed.sql` dicocokkan dengan PRD Bagian 10.1 |
| `app/` (halaman), `components/`, `lib/format.ts`, endpoint pendukung, handler `decide`, `bulk-approve`, `fallback`, cron, `.github/` | Array | Dzulqarnain | Handler `decide`/`bulk-approve`/`fallback`: Dzulqarnain memeriksa pemakaian RPC dan fungsi bersama |
| `PRD.md`, `PROJECT_CONTEXT.md`, `TASKS.md`, `README.md`, `AGENTS.md`, `GIT_WORKFLOW.md` | Sahl | Dzulqarnain atau Array | `PRD.md` dan `PROJECT_CONTEXT.md`: **kedua** anggota lain |

### 6.3 Aturan review

* Reviewer merespons dalam **24 jam**. Lewat dari itu, penulis menyapa di grup (hambatan > 4 jam pada jalur kritis langsung diangkat).
* Yang diperiksa: invariant (`AGENTS.md` Bagian 2), acceptance criteria terkait, tes, tampilan 375 px (UI), tidak ada secret, tidak ada salinan rumus di luar `lib/calc`.
* Komentar bertanda `nit:` tidak memblokir merge; komentar lain harus diselesaikan.
* Approve hanya setelah benar-benar memahami perubahan.

### 6.4 Merge

Penulis PR menggabungkan setelah: **1 approval**, CI hijau, Vercel Preview sukses, semua percakapan selesai. Gunakan **Squash and merge**; isi pesan dengan judul PR dan, bila ada, `Refs: T-xx / AC-xx`.

**Perubahan `PRD.md`, `PROJECT_CONTEXT.md`, skema tabel, atau kontrak JSON** (Invariant 8): buat PR `docs(prd): ...` lebih dulu dan gabungkan **hanya setelah kedua anggota lain menyetujui**. GitHub hanya menegakkan 1 approval, jadi syarat ini adalah kesepakatan tim. PR kode yang bergantung padanya dibuka sesudahnya.

---

## 7. Aturan Khusus Repositori Ini

* **Handler tipis:** `decide`, `bulk-approve`, dan `fallback` tidak berisi rumus maupun logika SQL; hanya validasi Zod, hitung ulang metrik lewat `lib/calc`, lalu RPC atau fungsi bersama di `lib/agent/`.
* **`lib/calc`:** PR wajib lulus `vitest`. Golden values (PRD Lampiran A) **tidak pernah diubah untuk membuat tes lulus**; perubahan golden berarti revisi PRD.
* **Migrasi Supabase:** migrasi yang sudah ada di `main` **tidak diedit**; buat migrasi baru. Nama berurutan (timestamp). Bila dua branch membuat migrasi bersamaan, yang kedua rebase dan menyesuaikan urutan.
* **System prompt:** perubahan `lib/agent/system-prompt.ts` menyertakan hasil agent eval (≥ 9/10 dari 10 run baseline) di deskripsi PR.
* **Titik rawan konflik:** `lib/schemas.ts`, `package.json` dan lockfile, `app/page.tsx`. Umumkan di grup sebelum mengubahnya dan buat PR-nya cepat selesai.
* **Dependency baru:** sebut alasan dan lisensinya di PR (daftar dependency dan lisensi dibutuhkan untuk proposal).
* **AI coding assistant:** tidak menjalankan `git push`, `merge`, `rebase`, `reset --hard`, force-push, tag, atau menghapus branch kecuali pengguna memintanya secara eksplisit pada pesan itu. Siapkan perintahnya, biarkan manusia yang menjalankan. Jangan memasukkan berkas `.env*` selain `.env.example` ke staging.

---

## 8. Konflik

1. `git fetch origin && git rebase origin/main`.
2. Buka berkas yang berkonflik, selesaikan tanda `<<<<<<<`, `=======`, `>>>>>>>`, jalankan tes.
3. `git add <file>` lalu `git rebase --continue`. Bila kacau: `git rebase --abort` dan tanya grup.
4. `git push --force-with-lease`.

Konflik di berkas kontrak (`lib/schemas.ts`, migrasi, `lib/calc`) jangan diselesaikan sendirian; konfirmasi dengan pemilik berkas.

**Lockfile:** jangan digabung manual. Ambil versi `main` lalu pasang ulang:
```bash
git checkout origin/main -- package-lock.json
npm install
```

---

## 9. Secret dan Repo Publik

Repo ini publik, jadi **anggap apa pun yang ter-push sudah bocor**.

* Yang tidak boleh masuk Git: `.env.local`, `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `RATE_LIMIT_SALT`, dump data, kunci pribadi. Hanya `.env.example` (nama variabel, tanpa nilai) yang di-commit.
* Sebelum commit: `git status` dan `git diff --staged`.
* **Bila secret terlanjur ter-push** (walau sudah dihapus di commit berikutnya):
  1. **Cabut dan buat ulang** kunci di Google AI Studio atau Supabase.
  2. Perbarui nilai di Vercel (Production dan Preview) dan `.env.local` semua anggota.
  3. Kabari grup.
  4. Membersihkan riwayat (jika perlu) dilakukan **setelah** rotasi, dan bukan pengganti rotasi.

---

## 10. Vercel dan Lingkungan

* **Production** otomatis ter-deploy dari `main`. **Setiap PR** mendapat **Preview** dengan URL sendiri; gunakan itu untuk menguji dan mencantumkannya di PR.
* Setelah merge, **cek deploy Production** berhasil dan halaman utama terbuka.
* **Pisahkan variabel lingkungan Preview dan Production** di Vercel. Preview memakai proyek Supabase **dev**, bukan database Production. Bila tidak, uji di Preview akan mengubah state demo publik (reset, staging, tarif).
* Proyek Supabase gratis dibatasi jumlahnya per organisasi (cek dashboard). Rencana: setelah freeze tidak ada Preview lagi, jadi proyek **dev** dapat dipakai sebagai database **demo final** 17 Jan (`PROJECT_CONTEXT.md` Bagian 11).
* Kuota Gemini dipakai bersama oleh Preview dan Production; jangan menjalankan agent eval berulang-ulang tanpa perlu.

---

## 11. Fase Kerja Hingga Freeze

| Periode | Aturan merge |
| :--- | :--- |
| Sampai 29 Des | Alur normal: PR + 1 approval + CI dan Preview hijau |
| 30 Des – 3 Jan (bug bash) | Hanya perbaikan bug dan pemenuhan AC. PR berlabel `bug` atau menyebut AC yang dipenuhi. Fitur baru ditolak dan masuk **Setelah Lomba** (`TASKS.md`). Video direkam **setelah merge terakhir** (3 Jan), karena guidebook mewajibkan versi yang sama dengan deployment dan repo. |
| 4 – 5 Jan | Hanya **blocker** (build gagal, tautan atau QR rusak, bug kritis pada alur demo). Ketiga anggota setuju di grup sebelum merge. Smoke test ulang setelah merge terakhir, dan periksa apakah video masih sesuai dengan versi yang di-deploy. |
| 5 Jan | Beri tag pada commit yang diunggah: `git tag -a v1.0.0-preliminary -m "Versi yang diunggah ke Tech League 2026" <sha>` lalu `git push origin v1.0.0-preliminary`. |
| 6 Jan, 23.59 WIB | **Freeze.** Kunci `main` (*Lock branch*, atau aturan *Restrict updates* pada ruleset). Pastikan tidak ada bot yang membuka PR. Tidak ada PR kode lagi. |
| 7 – 19 Jan | Hanya operasional (cek Supabase, cron, latihan Q&A). Tidak ada perubahan kode. |

**Hotfix** sebelum freeze: branch `fix/<singkat>` dari `main` terbaru, PR berlabel `hotfix`, tetap butuh 1 approval, CI, dan Preview. Tidak ada jalan pintas.

---

## 12. Kesalahan Umum dan Perintah Darurat

| Situasi | Perintah |
| :--- | :--- |
| Terlanjur commit di `main` lokal (belum push) | `git switch -c fix/<nama>` lalu `git switch main && git reset --hard origin/main` |
| Pesan commit terakhir salah (belum push) | `git commit --amend` |
| Batalkan commit terakhir, simpan perubahan (belum push) | `git reset --soft HEAD~1` |
| Rebase kacau | `git rebase --abort` |
| Membatalkan PR yang sudah masuk | `git switch -c fix/revert-<nama> origin/main && git revert <sha-squash>` lalu buka PR |
| Lupa sedang di branch mana | `git status -sb` |
| Terlanjur push secret | Bagian 9 |

---

## Lampiran A. Contoh CI (`.github/workflows/ci.yml`)

Berkas ini sudah tersedia di `.github/workflows/ci.yml`. Sebelum skeleton Next.js masuk belum ada `package-lock.json`, sehingga setiap langkah setelah checkout diberi guard `hashFiles('package-lock.json') != ''` agar `main` tidak merah; begitu lockfile ada, semua langkah berjalan. `--if-present` membuat CI tidak gagal sebelum script `lint` dan `test` ada. **Setelah skeleton dan `vitest` terpasang, hapus guard dan `--if-present` pada `test`**, supaya tes yang hilang tidak lolos diam-diam. Sesuaikan nama script dengan `package.json`. Nama job `ci` dipakai sebagai *required status check*.

```yaml
name: ci
on:
  pull_request:
  push:
    branches: [main]
jobs:
  ci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      # Sebelum skeleton Next.js masuk belum ada package-lock.json; langkah di
      # bawah dilewati agar `main` tidak merah. Begitu package-lock.json ada,
      # semua langkah berjalan penuh. Hapus guard ini (dan --if-present pada
      # test) setelah skeleton + vitest masuk. Lihat docs/GIT_WORKFLOW.md Lampiran A.
      - uses: actions/setup-node@v4
        if: hashFiles('package-lock.json') != ''
        with:
          node-version: 22
          cache: npm
      - run: npm ci
        if: hashFiles('package-lock.json') != ''
      - run: npm run lint --if-present
        if: hashFiles('package-lock.json') != ''
      - run: npx tsc --noEmit
        if: hashFiles('package-lock.json') != ''
      - run: npm test --if-present
        if: hashFiles('package-lock.json') != ''
```

## Lampiran B. Template PR (`.github/pull_request_template.md`)

```markdown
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
```
