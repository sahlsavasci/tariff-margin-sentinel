-- Tariff & Margin Sentinel — Migration 2: trigger audit (PRD Bagian 8.6)
-- Owner: Dzulqarnain. Reviewer: Array.
--
-- audit_logs bersifat immutable BAGI APLIKASI (Invariant 6, PRD 8.6):
--   * BEFORE UPDATE OR DELETE (per baris) -> selalu RAISE EXCEPTION
--   * BEFORE TRUNCATE (per statement)     -> selalu RAISE EXCEPTION
-- Batas yang diakui terbuka: pemilik database masih bisa menonaktifkan trigger
-- (mis. SET session_replication_role = replica). Jangan mengklaim
-- "tamper-proof"; gunakan frasa "immutable to the application".
-- Reset demo TIDAK menyentuh tabel ini (PRD 8.6 / 8.8).

CREATE OR REPLACE FUNCTION public.forbid_audit_log_modification()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is immutable to the application (PRD 8.6)';
END;
$$;

DROP TRIGGER IF EXISTS audit_logs_no_update ON public.audit_logs;
CREATE TRIGGER audit_logs_no_update
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.forbid_audit_log_modification();

DROP TRIGGER IF EXISTS audit_logs_no_truncate ON public.audit_logs;
CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON public.audit_logs
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.forbid_audit_log_modification();
