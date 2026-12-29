-- Tariff & Margin Sentinel — Migration 1: 7 tabel (PRD Bagian 8.1–8.7)
-- Owner: Dzulqarnain. Reviewer: Array (docs/GIT_WORKFLOW.md Bagian 6.2).
--
-- Sumber kebenaran: docs/PRD.md Bagian 8. Tipe dan nama kolom disalin persis.
-- Keputusan mengisi celah PRD (bukan perubahan skema, untuk ditinjau reviewer):
--   * PK UUID memakai DEFAULT gen_random_uuid() (bawaan PostgreSQL 13+).
--   * created_at / decided_at / started_at / updated_at DEFAULT now().
--   * agent_runs.trace DEFAULT '[]'; status DEFAULT 'RUNNING'.
--   * rate_staging.status DEFAULT 'PENDING_APPROVAL'.
--   * Boolean flag (is_agent_override, agent_note_rejected) DEFAULT false.
--   * FK memakai ON DELETE RESTRICT (tidak ada alur demo yang menghapus induk).
--
-- Sengaja TIDAK ditambahkan CHECK constraint (service_type, client_tier,
-- price_elasticity < 0): menambah constraint berarti mengubah skema, yang
-- menurut AGENTS.md Invariant 8 wajib lewat revisi PRD yang disetujui ketiga
-- anggota. Usulan sudah dicatat pada review seed; tambahkan di migrasi baru
-- setelah PRD Bagian 8.1 diperbarui.

-- ---------------------------------------------------------------------------
-- 8.1 routes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.routes (
  route_id              VARCHAR(16)  PRIMARY KEY,
  route_name            VARCHAR(100) NOT NULL,
  service_type          VARCHAR(50)  NOT NULL,
  client_name           VARCHAR(100) NOT NULL,
  client_tier           VARCHAR(20)  NOT NULL,
  contract_renewal_date DATE         NOT NULL,
  relationship_notes    TEXT         NOT NULL DEFAULT '',
  current_freight_rate  BIGINT       NOT NULL,
  min_margin_bp         INTEGER      NOT NULL,
  max_rate_increase_bp  INTEGER      NOT NULL,
  price_elasticity      NUMERIC(4,2) NOT NULL,
  monthly_trips_baseline INTEGER     NOT NULL,
  updated_at            TIMESTAMPTZ  NOT NULL DEFAULT now()
);

ALTER TABLE public.routes ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 8.2 route_costs — satu baris aktif per rute
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.route_costs (
  cost_id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id                   VARCHAR(16) NOT NULL REFERENCES public.routes (route_id),
  base_fuel_cost             BIGINT      NOT NULL,
  toll_and_port_cost         BIGINT      NOT NULL,
  driver_and_maintenance_cost BIGINT     NOT NULL,
  other_variable_cost        BIGINT      NOT NULL,
  is_active                  BOOLEAN     NOT NULL DEFAULT true,
  effective_date             DATE        NOT NULL
);

-- Constraint PRD 8.2: satu baris aktif per rute. PostgreSQL tidak mendukung
-- partial UNIQUE sebagai table constraint, sehingga ditulis sebagai
-- partial unique index (semantik identik).
CREATE UNIQUE INDEX IF NOT EXISTS route_costs_one_active_per_route
  ON public.route_costs (route_id)
  WHERE is_active;

ALTER TABLE public.route_costs ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 8.3 agent_runs — jejak eksekusi agen (trace = array event SSE, PRD 9.3)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.agent_runs (
  run_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id           VARCHAR(50)  NOT NULL,
  simulation_id      VARCHAR(64)  NULL,
  manager_instruction TEXT        NOT NULL,
  parsed_cost_shocks JSONB        NULL,
  route_filter       TEXT         NULL,
  agent_mode         VARCHAR(10)  NOT NULL,
  status             VARCHAR(20)  NOT NULL DEFAULT 'RUNNING',
  trace              JSONB        NOT NULL DEFAULT '[]'::jsonb,
  executive_summary  TEXT         NULL,
  error_code         VARCHAR(50)  NULL,
  model_name         VARCHAR(50)  NOT NULL,
  tool_calls_count   INTEGER      NOT NULL DEFAULT 0,
  duration_ms        INTEGER      NULL,
  ip_hash            VARCHAR(64)  NOT NULL,
  started_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  finished_at        TIMESTAMPTZ  NULL
);

ALTER TABLE public.agent_runs ENABLE ROW LEVEL SECURITY;

-- Pola kunci simulasi: hanya satu RUNNING (PRD 9.x, 409 SIMULATION_IN_PROGRESS)
CREATE INDEX IF NOT EXISTS idx_agent_runs_batch
  ON public.agent_runs (batch_id);
CREATE INDEX IF NOT EXISTS idx_agent_runs_running
  ON public.agent_runs (status) WHERE (status = 'RUNNING');

-- ---------------------------------------------------------------------------
-- 8.4 simulations — sumber angka TUNGGAL bagi create_staging_rate_proposal
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.simulations (
  simulation_id VARCHAR(64) PRIMARY KEY,
  run_id        UUID        NOT NULL REFERENCES public.agent_runs (run_id),
  cost_shocks   JSONB       NOT NULL,
  results       JSONB       NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.simulations ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_simulations_run ON public.simulations (run_id);

-- ---------------------------------------------------------------------------
-- 8.5 rate_staging — proposal tarif menunggu keputusan manusia
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rate_staging (
  staging_id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id                       VARCHAR(50)  NOT NULL,
  simulation_id                  VARCHAR(64)  NOT NULL,
  route_id                       VARCHAR(16)  NOT NULL REFERENCES public.routes (route_id),
  cost_shocks                    JSONB        NOT NULL,
  default_option                 VARCHAR(20)  NOT NULL,
  selected_option                VARCHAR(20)  NOT NULL,
  is_agent_override              BOOLEAN      NOT NULL DEFAULT false,
  evaluated_options              JSONB        NOT NULL,
  old_rate                       BIGINT       NOT NULL,
  projected_cost_per_trip        BIGINT       NOT NULL,
  proposed_rate                  BIGINT       NOT NULL,
  stressed_margin_bp             INTEGER      NOT NULL,
  proposed_margin_bp             INTEGER      NOT NULL,
  rate_change_bp                 INTEGER      NOT NULL,
  baseline_monthly_trips         INTEGER      NOT NULL,
  projected_monthly_trips        NUMERIC(10,4) NOT NULL,
  baseline_monthly_gross_profit  BIGINT       NOT NULL,
  stressed_monthly_gross_profit  BIGINT       NOT NULL,
  projected_monthly_gross_profit BIGINT       NOT NULL,
  risk_level                     VARCHAR(10)  NOT NULL,
  risk_reasons                   JSONB        NOT NULL DEFAULT '[]'::jsonb,
  rationale_template             TEXT         NOT NULL DEFAULT '',
  agent_note                     TEXT         NULL,
  agent_note_rejected            BOOLEAN      NOT NULL DEFAULT false,
  status                         VARCHAR(20)  NOT NULL DEFAULT 'PENDING_APPROVAL',
  created_at                     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  resolved_at                    TIMESTAMPTZ  NULL
);

ALTER TABLE public.rate_staging ENABLE ROW LEVEL SECURITY;

-- Pola Approval Gate dan bulk approve (PRD 8.8)
CREATE INDEX IF NOT EXISTS idx_rate_staging_batch
  ON public.rate_staging (batch_id);
CREATE INDEX IF NOT EXISTS idx_rate_staging_pending
  ON public.rate_staging (batch_id, status, risk_level);

-- ---------------------------------------------------------------------------
-- 8.6 audit_logs — immutable (dilindungi trigger di migrasi 2 + privilege di 4)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  log_id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staging_id                 UUID         NOT NULL REFERENCES public.rate_staging (staging_id),
  batch_id                   VARCHAR(50)  NOT NULL,
  route_id                   VARCHAR(16)  NOT NULL,
  cost_shocks                JSONB        NOT NULL,
  decision_action            VARCHAR(20)  NOT NULL,
  selected_option            VARCHAR(20)  NOT NULL,
  is_agent_override          BOOLEAN      NOT NULL,
  old_rate                   BIGINT       NOT NULL,
  final_rate                 BIGINT       NOT NULL,
  final_margin_bp            INTEGER      NOT NULL,
  final_projected_trips      NUMERIC(10,4) NOT NULL,
  final_monthly_gross_profit BIGINT       NOT NULL,
  final_risk_reasons         JSONB        NOT NULL,
  simulation_id              VARCHAR(64)  NOT NULL,
  default_option             VARCHAR(20)  NOT NULL,
  agent_note                 TEXT         NULL,
  decision_maker             VARCHAR(100) NOT NULL,
  decision_notes             TEXT         NULL,
  decided_at                 TIMESTAMPTZ  NOT NULL DEFAULT now()
);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Halaman /audit membaca riwayat per batch (PRD Bagian 11)
CREATE INDEX IF NOT EXISTS idx_audit_logs_batch
  ON public.audit_logs (batch_id, decided_at);

-- ---------------------------------------------------------------------------
-- 8.7 rate_limits — rate limit di database, tidak pernah di memori
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rate_limits (
  key          VARCHAR(128) NOT NULL,
  window_start TIMESTAMPTZ  NOT NULL,
  count        INTEGER      NOT NULL DEFAULT 1,
  PRIMARY KEY (key, window_start)
);

ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
