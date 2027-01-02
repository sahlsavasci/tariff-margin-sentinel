-- Tariff & Margin Sentinel — Migration 5: GRANT eksplisit untuk service_role (usulan)
-- Pemilik migrasi: Dzulqarnain.
--
-- Sejak 30 Mei 2026 project Supabase baru tidak lagi memberi hak akses tabel
-- otomatis ke anon, authenticated, dan service_role (changelog Supabase 45329).
-- Tanpa berkas ini, supabase-js gagal dengan "permission denied for table ...".
--
-- Hanya hak yang dipakai aplikasi. Tulis ke routes, route_costs, dan audit_logs
-- tetap tertutup (PRD 4.1). rate_limits hanya disentuh lewat RPC.

GRANT USAGE ON SCHEMA public TO service_role;

GRANT SELECT ON TABLE public.routes, public.route_costs, public.audit_logs TO service_role;
GRANT SELECT, INSERT ON TABLE public.simulations TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.agent_runs, public.rate_staging TO service_role;
