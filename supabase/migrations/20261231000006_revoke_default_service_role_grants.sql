-- Tariff & Margin Sentinel — Migration 6: normalisasi privilege service_role
-- Pemilik migrasi: Dzulqarnain.
--
-- Project Supabase yang lebih lama masih memberi default privileges luas
-- (termasuk DELETE/TRUNCATE) ke service_role pada tabel public. Migration 5
-- hanya menambah grant minimal, sehingga sisa default seperti DELETE pada
-- agent_runs/simulations/rate_staging dan UPDATE/DELETE langsung pada
-- rate_limits masih ada.
--
-- Migration ini mencabut semua privilege tabel service_role lalu memberi
-- kembali hanya yang benar-benar dipakai aplikasi (PRD 4.1, AGENTS Bagian 5).
-- Tidak melemahkan aturan apa pun: routes/route_costs tetap read-only,
-- audit_logs tetap read-only, dan rate_limits hanya disentuh lewat RPC
-- SECURITY DEFINER hit_rate_limit.

REVOKE ALL PRIVILEGES ON TABLE
  public.routes,
  public.route_costs,
  public.audit_logs,
  public.simulations,
  public.agent_runs,
  public.rate_staging,
  public.rate_limits
FROM service_role;

GRANT SELECT ON TABLE
  public.routes,
  public.route_costs,
  public.audit_logs
TO service_role;

GRANT SELECT, INSERT ON TABLE public.simulations TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.agent_runs, public.rate_staging TO service_role;

-- Cegah tabel baru di schema public otomatis mewarisi default grant Supabase
-- yang terlalu luas. Tabel baru harus diberi GRANT eksplisit sesuai PRD 4.1.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL PRIVILEGES ON TABLES FROM service_role;
