-- Tariff & Margin Sentinel — Migration 4: pencabutan privilege tulis (PRD 4.1)
-- Owner: Dzulqarnain. Reviewer: Array.
--
-- PRD 4.1: role aplikasi (service_role) TIDAK punya:
--   * UPDATE / DELETE pada routes dan route_costs
--   * INSERT / UPDATE / DELETE / TRUNCATE pada audit_logs
-- Perubahan tarif HANYA lewat RPC SECURITY DEFINER (Migration 3, PRD 8.8).
-- SELECT tidak dicabut (endpoint routes/staging/audit perlu membaca).
-- seed.sql tetap bisa dijalankan karena dieksekusi sebagai pemilik database
-- (postgres), bukan service_role.
--
-- Jangan pernah menambahkan migrasi yang melemahkan aturan ini
-- (AGENTS.md Bagian 5).

REVOKE UPDATE, DELETE ON TABLE public.routes      FROM service_role;
REVOKE UPDATE, DELETE ON TABLE public.route_costs FROM service_role;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.audit_logs FROM service_role;

-- Eksekusi RPC hanya untuk role aplikasi; buang akses publik bawaan.
REVOKE EXECUTE ON FUNCTION public.resolve_staging_decision(UUID, TEXT, JSONB, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.resolve_staging_decision(UUID, TEXT, JSONB, TEXT, TEXT)
  TO service_role;

REVOKE EXECUTE ON FUNCTION public.bulk_approve_low_risk(TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.bulk_approve_low_risk(TEXT, TEXT, TEXT)
  TO service_role;

REVOKE EXECUTE ON FUNCTION public.reset_demo()
  FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.reset_demo()
  TO service_role;

REVOKE EXECUTE ON FUNCTION public.hit_rate_limit(TEXT, INTEGER, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.hit_rate_limit(TEXT, INTEGER, INTEGER)
  TO service_role;
