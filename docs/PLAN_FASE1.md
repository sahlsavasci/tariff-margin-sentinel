# Rencana Fase 1: Skeleton Next.js, Fixtures Rute, CI Penuh (T-10)

Branch: `feat/ui-skeleton` dari `main` @ 47322cf. Disusun 21 Des 2026.

## Versi terkunci

| Paket | Versi | Sumber |
| :--- | :--- | :--- |
| node (lokal) | 24.20.0 | Menyimpang dari .nvmrc 22; disetujui pemilik untuk fase ini. CI tetap Node 22. |
| next | 16.5.3 | latest; mayor 16.0.0 rilis 22 Okt 2025 (> 30 hari) |
| create-next-app | 16.5.3 | ikut next |
| eslint-config-next | 16.5.3 | ikut next |
| react / react-dom | 19.3.1 | latest |
| typescript | 6.0.3 | latest 7.1.2 ditolak: eslint-config-next dan typescript-eslint minta `<6.1.0` |
| eslint | 9.39.5 | latest 10.17.0 ditolak: scaffold memakai ^10 tetapi `npm ls` menandai invalid (peer eslint-plugin-react/import/jsx-a11y maksimal ^9) |
| tailwindcss | 4.3.5 | latest |
| @tailwindcss/turbopack | 4.3.5 | bawaan scaffold (pengganti postcss), disamakan dengan tailwindcss |
| @types/node | 22.20.8 | scaffold ^20; dinaikkan ke 22 agar cocok engines dan peer vitest (^22 \|\| >=24) |
| @types/react / @types/react-dom | 19.3.4 / 19.3.0 | bawaan scaffold |
| recharts | 3.11.3 | latest |
| vitest | 5.1.2 | latest |
| shadcn (CLI) | 4.24.1 | latest |
| zod | 4.6.7 | latest; feat/calc-schemas tidak punya package.json, header schemas.ts kompatibel v4 |

Dependency bawaan scaffold dan shadcn init dikunci ke versi yang terpasang di lockfile.

## Berkas

- Section A: package.json, package-lock.json, tsconfig.json, next.config.ts,
  eslint.config.mjs, app/layout.tsx, app/page.tsx, app/globals.css
  (scaffold 16.5.3 tidak membuat postcss.config.mjs; Tailwind lewat loader turbopack)
- Section C: components.json, components/ui/button.tsx, lib/utils.ts, vitest.config.ts
- Section E: fixtures/routes.json
- Section F: .github/workflows/ci.yml (T-10)
- Test: tests/package.test.ts, tests/secrets.test.ts, tests/fixtures.test.ts, tests/ci.test.ts,
  tests/eslint.test.ts
