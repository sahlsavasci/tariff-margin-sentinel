# Tariff & Margin Sentinel

<!-- TODO (Array, QA 4-5 Jan; jangan diunggah sebelum terisi): ganti <<LIVE_URL>> (2 tempat: header dan Demo Access) dengan URL Vercel publik. Cek: grep -n "<<" README.md harus kosong. -->

**A human-in-the-loop AI agent that protects per-route gross margin when freight costs shock, without losing contract clients.**

*Tech League 2026 · GDG on Campus IPB University · Software Development · Theme: "Agentic Era: Human-AI Collaboration in the Digital Economy"*

**Team Bismillah Jackpot (IQ + Ketenangan + Tawakal + Ikhtiar):** Sahl (Product Lead, Business Logic) · Dzulqarnain (AI Agent and Core Backend) · Array (Frontend, Supporting API, Deployment)

**Live demo (no login):** <<LIVE_URL>>

<!-- Replace with the poster QR image if desired: ![QR](docs/qr.png) -->

---

## The Problem

B2B trucking companies sell transport at a **per-trip rate locked by contract**, often with a **cap on rate increases** (e.g. 5%). Fuel and toll costs can rise at any time. The result:

- **Silent margin erosion.** Route RT-01 loses about IDR 14.7M of monthly profit when diesel rises 20% and tolls 15% and the rate is held.
- **A pricing dilemma.** Raising the rate beyond the contract cap triggers a *churn cliff*, and the company ends up worse off than doing nothing.
- **Context a formula cannot read.** A client who is re-tendering vendors should not receive a rate increase, even if the numbers say so.

Sentinel prepares per-route rate proposals from a natural-language cost scenario, reads client context, and **stops at a mandatory human approval gate** before any rate changes.

---

## Key Features

- **Natural-language scenarios.** "Diesel +20% and tolls +15% on all routes" becomes structured `cost_shocks` + `route_filter`, with 3 one-click presets.
- **Deterministic evaluation of three options per route:** `FULL_RECOVERY`, `CONTRACT_CAPPED`, `HOLD_CURRENT`, with margin, projected trips (churn cliff included), monthly profit, and risk flags.
- **Deterministic default policy:** the smallest increase that restores minimum margin without breaching the contract.
- **Context-aware override.** The agent may depart from the default only because of a client's `relationship_notes`. Every override is automatically `HIGH_RISK`.
- **Live agent trace.** Plan, tool calls, and results stream over SSE and are persisted in `agent_runs`, so the trace survives a page refresh.
- **Approval Gate.** Bulk-approve `LOW_RISK` items; review `HIGH_RISK` items one by one with a 3-option comparison and a profit-vs-rate curve. Actions: **Approve / Adjust Tarif / Reject**.
- **Atomic, auditable decisions.** A Postgres RPC locks the row, checks staleness, updates the rate, and writes the audit log in a single transaction.
- **Deterministic fallback.** If Gemini is unavailable, the **"Jalankan Kebijakan Default (tanpa AI)"** button (run default policy, no AI) still produces proposals and holds them at the Approval Gate.
- **Public-demo hardening.** Database-backed rate limits, a single-run lock, daily auto-reset, keep-alive cron.
- **Mobile-first UI.** Usable at 375 px, `HIGH_RISK` shown with icon and text label ("Perlu Tinjauan"), not color alone. The UI language is Indonesian.

### What the AI can and cannot do

| The agent **can** | The agent **cannot** |
| :--- | :--- |
| Parse a scenario into cost shocks and a route filter | Produce any stored number (numbers come from `lib/calc` and the `simulations` table) |
| Choose an option code per route (default or override) | Approve, reject, or change a rate |
| Write number-free negotiation notes (validated server-side) | Write to `routes` or `audit_logs` |
| Call 3 declared tools only | Call any tool that decides, resets, or writes |

---

## Tech Stack

| Layer | Technology | Notes |
| :--- | :--- | :--- |
| Framework | Next.js (App Router) + TypeScript (strict) | Single full-stack repo |
| UI | Tailwind CSS, shadcn/ui, Recharts | Responsive from 360 px |
| Calculation | Pure TypeScript module `lib/calc/` | One formula source for server and client Adjust preview |
| Validation and tests | Zod, Vitest | Golden tests cover every value in PRD Appendix A |
| Database | Supabase PostgreSQL + `plpgsql` RPC | Money as `BIGINT`, percents as integer basis points, RLS enabled |
| AI agent | OpenRouter (OpenAI-compatible Chat Completions), manual loop, `temperature: 0` | Provider dipilih lewat `AI_PROVIDER`; model pinned via `OPENROUTER_MODEL` |
| Streaming | Route handler + Server-Sent Events | Events also persisted to `agent_runs.trace` |
| Hosting | Vercel + Vercel Cron | `maxDuration` of 60 s for simulate |

### Architecture

```mermaid
flowchart LR
    M[Manager] -->|natural-language instruction| UI[Next.js UI]
    UI -->|SSE| SIM["/api/agent/simulate"]
    SIM --> G[OpenRouter LLM loop]
    G -->|tool 1| T1[get_route_cost_data]
    G -->|tool 2| T2[evaluate_route_options]
    G -->|tool 3| T3[create_staging_rate_proposal]
    T2 --> CALC[lib/calc deterministic]
    UI -.->|model fails| FB["/api/agent/fallback"]
    FB --> CALC
    T1 & T2 & T3 --> DB[(Supabase Postgres)]
    SIM -.->|trace per event| RUNS[(agent_runs)]
    UI -.->|polling if SSE drops| RUNS
    UI -->|Approve / Adjust / Reject| DEC["/api/staging/:id/decide"]
    DEC --> CALC
    DEC -->|atomic RPC| DB
    DB --> AUD[(audit_logs immutable)]
```

Flow: instruction → agent plan → 3 tool calls → staging (`PENDING_APPROVAL`) → human decision → atomic RPC → active rate + audit log.

---

## System Prerequisites

- **Node.js** 22 (see `.nvmrc`) and **npm**
- A **Supabase** project (the free tier is sufficient)
- An **OpenRouter API key** and a tool-calling model slug (e.g. `google/gemini-2.5-flash` or `openai/gpt-4o-mini`)
- A **Vercel** account (only for deployment)
- Optional: Supabase CLI for applying migrations from the terminal

---

## Environment Variables

Copy `.env.example` to `.env.local` and fill in your own values. **Never commit `.env.local`.** All variables are server-only; no secret may use the `NEXT_PUBLIC_` prefix.

| Variable | Purpose |
| :--- | :--- |
| `AI_PROVIDER` | LLM provider for the agent loop; currently `openrouter` (default) |
| `OPENROUTER_API_KEY` | OpenRouter API credential (server only) |
| `OPENROUTER_MODEL` | Pinned OpenRouter model slug, e.g. `google/gemini-2.5-flash` |
| `OPENROUTER_BASE_URL` | Optional OpenRouter API base URL; default `https://openrouter.ai/api/v1` |
| `GEMINI_API_KEY` | Reserved for the PRD Gemini provider; not used by the current OpenRouter path |
| `GEMINI_MODEL` | Reserved for the PRD Gemini provider; default `gemini-3.6-flash` |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key (server only) |
| `CRON_SECRET` | Shared secret for `/api/cron/daily` |
| `RATE_LIMIT_SALT` | Salt for hashing client IPs in rate limiting |

---

## Getting Started

```bash
# 1. Clone and install
git clone https://github.com/sahlsavasci/tariff-margin-sentinel.git
cd tariff-margin-sentinel
npm install

# 2. Configure environment
cp .env.example .env.local
# edit .env.local with your own keys

# 3. Prepare the database (Supabase)
#    Apply every file in supabase/migrations/ (tables, audit triggers, RPCs),
#    then run supabase/seed.sql to load the 6 demo routes.
#    Example with the Supabase CLI:
supabase link --project-ref <your-project-ref>
supabase db push
#    then execute supabase/seed.sql in the Supabase SQL editor

# 4. Run locally
npm run dev
# open http://localhost:3000
```

**Run the tests**

```bash
npm test                              # Vitest, including golden tests for lib/calc
npx tsx scripts/agent-eval.ts         # agent evaluation (needs OPENROUTER_API_KEY + OPENROUTER_MODEL)
```

**Deploy to Vercel**

1. Import the repository and set the environment variables above.
2. Keep the cron entry `5 17 * * *` (UTC, equals 00:05 WIB) calling `/api/cron/daily` with `CRON_SECRET`; it keeps Supabase awake and resets the demo.
3. Confirm `maxDuration = 60` on `/api/agent/simulate`.

---

## Usage Example: Baseline Scenario (Diesel +20%, Tolls +15%)

Seed state: 6 routes, total monthly gross profit **IDR 247,750,000**, average margin **26.8%**. The UI formats currency as `Rp4.725.000`; this README writes `IDR 4,725,000`.

1. Click **Preset 1**: *"Solar naik 20% dan tol naik 15% di semua rute. Pilihkan strategi tarif teraman."*
2. Watch the trace: a plan, then three tool calls (`get_route_cost_data` → `evaluate_route_options` → `create_staging_rate_proposal`).
3. The Approval Gate shows **2 `LOW_RISK` and 4 `HIGH_RISK`** proposals:

| Route | Default | Agent choice | Proposed rate (IDR) | Risk |
| :--- | :--- | :--- | ---: | :--- |
| RT-01 Semarang–Surabaya | `CONTRACT_CAPPED` | `CONTRACT_CAPPED` | 4,725,000 | HIGH (below minimum margin) |
| RT-02 Jakarta–Bandung | `CONTRACT_CAPPED` | `CONTRACT_CAPPED` | 2,940,000 | HIGH (below minimum margin) |
| RT-03 Surabaya–Banyuwangi | `CONTRACT_CAPPED` | `CONTRACT_CAPPED` | 5,460,000 | HIGH (below minimum margin) |
| RT-04 Solo–Semarang | `FULL_RECOVERY` | `FULL_RECOVERY` | 1,961,000 | LOW |
| RT-05 Bekasi–Cikarang/Karawang | `FULL_RECOVERY` | **`HOLD_CURRENT` (override)** | 1,500,000 | HIGH (override + below minimum margin) |
| RT-06 Semarang–Yogyakarta | `FULL_RECOVERY` | `FULL_RECOVERY` | 1,730,000 | LOW |

4. Click **Approve Semua Low-Risk** (approve all low-risk): RT-04 becomes IDR 1,961,000 and RT-06 becomes IDR 1,730,000, with two new audit entries.
5. Open **RT-05**. The client is re-tendering vendors, so the agent holds the rate and hands the decision to you. Holding costs about IDR 1,573,733/month, against a contract worth about IDR 38M/month.
6. Open **RT-01** and review the three options:

| Option | Rate (IDR) | Change | Margin | Trips/month | Monthly profit (IDR) |
| :--- | ---: | ---: | ---: | ---: | ---: |
| `FULL_RECOVERY` | 4,824,000 | +7.20% | 25.01% | 24.1254 | 29,107,343 |
| `CONTRACT_CAPPED` | 4,725,000 | +5.00% | 23.44% | 38.4000 | 42,528,000 |
| `HOLD_CURRENT` | 4,500,000 | 0.00% | 19.61% | 40.0000 | 35,300,000 |

   Passing the contract cap triggers the churn cliff, so full recovery earns *less* than holding the rate.
7. Choose **Adjust Tarif**, enter IDR 4,770,000, add a decision note (at least 10 characters), and a decision-maker name. The live preview shows a 24.16% margin, 26.6560 trips, and IDR 30,721,040 profit, flagged `EXCEEDS_CONTRACT_CAP`, `RATE_CHANGE_EXCEEDS_5_PCT`, `BELOW_MIN_MARGIN_TARGET`, and `PROFIT_WORSE_THAN_NO_ACTION`.
8. Open **/audit** to see every decision with the default option, the chosen option, and the agent's note.

All reference values are verified in `docs/PRD.md` Appendix A and enforced by golden tests.

---

## Demo Access

- **URL:** <<LIVE_URL>>. **No login required.**
- **Availability:** kept online until **19 January 2027, 23:59 WIB**.
- **Shared state.** All visitors use the same data. If another visitor creates a newer batch or changes a rate, your pending draft is marked `SUPERSEDED` and the UI says so. Use the demo reset control at any time; the demo also resets automatically every day at 00:05 WIB.
- **Rate limits** (per IP):

| Action | Limit |
| :--- | :--- |
| Run an agent simulation | 5 per 10 minutes and 30 per day |
| Reset demo | 3 per 10 minutes |
| Staging decisions | 60 per 10 minutes |

  Exceeding a limit returns `429` with a wait time. Only one simulation can run at a time.
- **Gemini unavailable or quota exhausted?** Use **"Jalankan Kebijakan Default (tanpa AI)"**. It produces default proposals (3 `LOW` / 3 `HIGH`, no override) and still holds everything at the Approval Gate.
- **Decision maker:** since there is no login, enter any name (3–100 characters); it is recorded in the audit log.

---

## Known Limitations

- All clients, routes, and relationship notes are **fictional synthetic data**. Price elasticity and churn-cliff parameters are stated assumptions; sensitivity analysis is in `docs/PRD.md` Appendix A.5.
- `audit_logs` is protected from the application by triggers (UPDATE, DELETE, TRUNCATE) and revoked write privileges. A database owner can still disable triggers; a row-level hash chain is on the roadmap.
- No authentication in the demo; production would need SSO with roles and director-level approval above contract caps.

---

## Documentation

| File | Purpose |
| :--- | :--- |
| [`docs/PRD.md`](docs/PRD.md) | Formulas, schema, API contracts, acceptance criteria, golden values |
| [`docs/PROJECT_CONTEXT.md`](docs/PROJECT_CONTEXT.md) | Business context, rules, demo script, Q&A prep |
| [`docs/GIT_WORKFLOW.md`](docs/GIT_WORKFLOW.md) | Branching, commit, PR, and review rules (Indonesian) |
| [`docs/DB_SERVER.md`](docs/DB_SERVER.md) | Server Supabase client exports, `agent_runs` trace helpers, CP-2 handoff |
| [`AGENTS.md`](AGENTS.md) | Guardrails for AI coding assistants |
| [`TASKS.md`](TASKS.md) | Active team task list (Indonesian) |

---

## License and Acknowledgments

Released under the **MIT** license. See [`LICENSE`](LICENSE).

Acknowledgments:

- **GDG on Campus IPB University** for organizing Tech League 2026.
- **Google Gemini API**, **Supabase**, **Vercel**, **Next.js**, **shadcn/ui**, **Recharts**, **Zod**, and **Vitest**.
- AI assistants were used during development, as declared in the originality statement submitted with this entry.
- All company, client, and route names in the demo data are fictional and unaffiliated with any real organization.
