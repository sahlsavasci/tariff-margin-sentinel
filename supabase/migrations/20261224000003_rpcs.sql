-- Tariff & Margin Sentinel — Migration 3: 4 RPC wajib (PRD Bagian 8.8)
-- Owner: Dzulqarnain. Reviewer: Array.
--
-- Semua RPC SECURITY DEFINER dengan search_path TERKUNCI (Invariant 5,
-- PRD 4.1). Ini adalah SATU-SATUNYA jalur mutasi tarif: role aplikasi tidak
-- punya UPDATE/DELETE pada routes/route_costs (Migration 4).
-- SQL tidak mengimplementasikan ulang rumus (Invariant 3): metrik final dihitung
-- lib/calc di route handler lalu dikirim via parameter; RPC hanya memvalidasi,
-- menulis, dan mencatat audit dalam SATU transaksi.

-- ===========================================================================
-- 1) resolve_staging_decision (PRD 8.8)
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.resolve_staging_decision(
  p_staging_id     UUID,
  p_action         TEXT,     -- 'APPROVED' | 'ADJUSTED' | 'REJECTED'
  p_final_metrics  JSONB,    -- dari lib/calc di handler: final_rate, final_margin_bp,
                             -- final_projected_trips, final_monthly_gross_profit,
                             -- final_risk_reasons
  p_decision_maker TEXT,
  p_notes          TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_staging       public.rate_staging%ROWTYPE;
  v_route_rate    BIGINT;
  v_final_rate    BIGINT;
  v_final_margin  INTEGER;
  v_final_trips   NUMERIC(10,4);
  v_final_profit  BIGINT;
  v_risk_reasons  JSONB;
BEGIN
  -- Validasi input keputusan (PRD 7 / AGENTS Bagian 5)
  IF p_decision_maker IS NULL OR length(btrim(p_decision_maker)) < 3
     OR length(btrim(p_decision_maker)) > 100 THEN
    RAISE EXCEPTION 'INVALID_DECISION_MAKER';
  END IF;
  IF p_action NOT IN ('APPROVED', 'ADJUSTED', 'REJECTED') THEN
    RAISE EXCEPTION 'INVALID_ACTION';
  END IF;

  SELECT * INTO v_staging
  FROM public.rate_staging
  WHERE staging_id = p_staging_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'STAGING_NOT_FOUND';
  END IF;

  -- Status harus PENDING_APPROVAL (dipetakan handler ke 409 NOT_PENDING)
  IF v_staging.status <> 'PENDING_APPROVAL' THEN
    RETURN jsonb_build_object(
      'result', 'NOT_PENDING',
      'staging_id', p_staging_id,
      'status', v_staging.status
    );
  END IF;

  -- Staleness: tarif aktif berubah sejak staging dibuat -> SUPERSEDED (409 STALE)
  SELECT current_freight_rate INTO v_route_rate
  FROM public.routes WHERE route_id = v_staging.route_id;

  IF v_route_rate IS DISTINCT FROM v_staging.old_rate THEN
    UPDATE public.rate_staging
    SET status = 'SUPERSEDED', resolved_at = now()
    WHERE staging_id = p_staging_id;

    RETURN jsonb_build_object(
      'result', 'STALE',
      'staging_id', p_staging_id,
      'status', 'SUPERSEDED',
      'current_rate', v_route_rate,
      'old_rate', v_staging.old_rate
    );
  END IF;

  -- Metrik final selalu dari handler (lib/calc), bukan dihitung ulang di SQL
  v_final_rate   := (p_final_metrics->>'final_rate')::BIGINT;
  v_final_margin := (p_final_metrics->>'final_margin_bp')::INTEGER;
  v_final_trips  := (p_final_metrics->>'final_projected_trips')::NUMERIC(10,4);
  v_final_profit := (p_final_metrics->>'final_monthly_gross_profit')::BIGINT;
  v_risk_reasons := COALESCE(p_final_metrics->'final_risk_reasons', '[]'::jsonb);

  IF v_final_rate IS NULL OR v_final_margin IS NULL
     OR v_final_trips IS NULL OR v_final_profit IS NULL THEN
    RAISE EXCEPTION 'MISSING_FINAL_METRICS';
  END IF;

  -- APPROVED harus mempertahankan tarif proposal (angka hanya dari simulations)
  IF p_action = 'APPROVED' AND v_final_rate <> v_staging.proposed_rate THEN
    RAISE EXCEPTION 'APPROVED_RATE_MISMATCH';
  END IF;

  -- Validasi khusus ADJUSTED (PRD 7 / AGENTS Bagian 5), tanpa float:
  -- kelipatan Rp1.000, di atas biaya, dan <= 115% tarif lama
  IF p_action = 'ADJUSTED' THEN
    IF v_final_rate % 1000 <> 0 THEN
      RAISE EXCEPTION 'ADJUSTED_NOT_MULTIPLE_OF_1000';
    END IF;
    IF v_final_rate <= v_staging.projected_cost_per_trip THEN
      RAISE EXCEPTION 'ADJUSTED_BELOW_COST';
    END IF;
    IF v_final_rate * 10000 > 11500 * v_staging.old_rate THEN
      RAISE EXCEPTION 'ADJUSTED_EXCEEDS_115_PERCENT';
    END IF;
  END IF;

  -- Catatan wajib saat HIGH_RISK atau aksi ADJUSTED/REJECTED (>= 10 karakter)
  IF (v_staging.risk_level = 'HIGH_RISK' OR p_action IN ('ADJUSTED', 'REJECTED'))
     AND (p_notes IS NULL OR length(btrim(p_notes)) < 10) THEN
    RAISE EXCEPTION 'DECISION_NOTES_REQUIRED';
  END IF;

  UPDATE public.rate_staging
  SET status = p_action, resolved_at = now()
  WHERE staging_id = p_staging_id;

  -- Tarif aktif hanya berubah pada APPROVED/ADJUSTED; REJECTED tidak mengubah
  IF p_action IN ('APPROVED', 'ADJUSTED') THEN
    UPDATE public.routes
    SET current_freight_rate = v_final_rate, updated_at = now()
    WHERE route_id = v_staging.route_id;
  END IF;

  INSERT INTO public.audit_logs (
    staging_id, batch_id, route_id, cost_shocks, decision_action,
    selected_option, is_agent_override, old_rate, final_rate,
    final_margin_bp, final_projected_trips, final_monthly_gross_profit,
    final_risk_reasons, simulation_id, default_option, agent_note,
    decision_maker, decision_notes, decided_at
  ) VALUES (
    v_staging.staging_id, v_staging.batch_id, v_staging.route_id,
    v_staging.cost_shocks, p_action, v_staging.selected_option,
    v_staging.is_agent_override, v_staging.old_rate, v_final_rate,
    v_final_margin, v_final_trips, v_final_profit, v_risk_reasons,
    v_staging.simulation_id, v_staging.default_option, v_staging.agent_note,
    btrim(p_decision_maker), p_notes, now()
  );

  RETURN jsonb_build_object(
    'result', 'OK',
    'staging_id', p_staging_id,
    'status', p_action,
    'route_id', v_staging.route_id,
    'old_rate', v_staging.old_rate,
    'final_rate', v_final_rate
  );
END;
$$;

-- ===========================================================================
-- 2) bulk_approve_low_risk (PRD 8.8) — satu transaksi untuk seluruh batch
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.bulk_approve_low_risk(
  p_batch_id       TEXT,
  p_decision_maker TEXT,
  p_notes          TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row         public.rate_staging%ROWTYPE;
  v_route_rate  BIGINT;
  v_approved    INTEGER := 0;
  v_superseded  INTEGER := 0;
  v_details     JSONB   := '[]'::jsonb;
BEGIN
  IF p_decision_maker IS NULL OR length(btrim(p_decision_maker)) < 3
     OR length(btrim(p_decision_maker)) > 100 THEN
    RAISE EXCEPTION 'INVALID_DECISION_MAKER';
  END IF;

  FOR v_row IN
    SELECT * FROM public.rate_staging
    WHERE batch_id = p_batch_id
      AND risk_level = 'LOW_RISK'
      AND status = 'PENDING_APPROVAL'
    ORDER BY route_id
    FOR UPDATE
  LOOP
    SELECT current_freight_rate INTO v_route_rate
    FROM public.routes WHERE route_id = v_row.route_id;

    -- Item stale menjadi SUPERSEDED dan dilaporkan (PRD 8.8)
    IF v_route_rate IS DISTINCT FROM v_row.old_rate THEN
      UPDATE public.rate_staging
      SET status = 'SUPERSEDED', resolved_at = now()
      WHERE staging_id = v_row.staging_id;
      v_superseded := v_superseded + 1;
      v_details := v_details || jsonb_build_object(
        'route_id', v_row.route_id, 'result', 'SUPERSEDED');
      CONTINUE;
    END IF;

    -- Metrik final = nilai proposal pada staging (sudah dari simulations/lib/calc)
    UPDATE public.rate_staging
    SET status = 'APPROVED', resolved_at = now()
    WHERE staging_id = v_row.staging_id;

    UPDATE public.routes
    SET current_freight_rate = v_row.proposed_rate, updated_at = now()
    WHERE route_id = v_row.route_id;

    INSERT INTO public.audit_logs (
      staging_id, batch_id, route_id, cost_shocks, decision_action,
      selected_option, is_agent_override, old_rate, final_rate,
      final_margin_bp, final_projected_trips, final_monthly_gross_profit,
      final_risk_reasons, simulation_id, default_option, agent_note,
      decision_maker, decision_notes, decided_at
    ) VALUES (
      v_row.staging_id, v_row.batch_id, v_row.route_id, v_row.cost_shocks,
      'APPROVED', v_row.selected_option, v_row.is_agent_override,
      v_row.old_rate, v_row.proposed_rate, v_row.proposed_margin_bp,
      v_row.projected_monthly_trips, v_row.projected_monthly_gross_profit,
      v_row.risk_reasons, v_row.simulation_id, v_row.default_option,
      v_row.agent_note, btrim(p_decision_maker), p_notes, now()
    );

    v_approved := v_approved + 1;
    v_details := v_details || jsonb_build_object(
      'route_id', v_row.route_id, 'result', 'APPROVED',
      'final_rate', v_row.proposed_rate);
  END LOOP;

  RETURN jsonb_build_object(
    'result', 'OK',
    'batch_id', p_batch_id,
    'approved', v_approved,
    'superseded', v_superseded,
    'details', v_details
  );
END;
$$;

-- ===========================================================================
-- 3) reset_demo (PRD 8.8) — kembalikan demo ke seed; audit_logs TIDAK disentuh
-- ===========================================================================
-- Nilai di bawah disalin verbatim dari PRD Bagian 10.1 dan HARUS tetap sinkron
-- dengan supabase/seed.sql (pemilik: Sahl). Bila seed berubah melalui revisi
-- PRD, perbarui kedua berkas di PR yang sama.

CREATE OR REPLACE FUNCTION public.reset_demo()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cancelled INTEGER := 0;
  v_released  INTEGER := 0;
BEGIN
  -- routes: nilai verbatim PRD 10.1 (updated_at tetap, deterministik seperti seed)
  INSERT INTO public.routes (
    route_id, route_name, service_type, client_name, client_tier,
    contract_renewal_date, relationship_notes, current_freight_rate,
    min_margin_bp, max_rate_increase_bp, price_elasticity,
    monthly_trips_baseline, updated_at
  ) VALUES
    ('RT-01', 'Semarang–Surabaya', 'FTL', 'PT Baja Pantura Logam', 'STANDARD',
     '2027-06-30',
     'Klien FTL lama, sensitif harga, membandingkan penawaran dua vendor lain setiap kuartal.',
     4500000, 2500, 500, -0.80, 40, TIMESTAMP '2026-12-01 00:00:00+00'),
    ('RT-02', 'Jakarta–Bandung', 'LTL/Box', 'CV Kirim Kilat Priangan', 'STANDARD',
     '2027-09-30',
     'Pengiriman LTL rutin untuk gudang e-commerce. Tidak ada isu hubungan.',
     2800000, 2400, 500, -1.10, 60, TIMESTAMP '2026-12-01 00:00:00+00'),
    ('RT-03', 'Surabaya–Banyuwangi', 'FTL', 'PT Agro Ujung Timur', 'STRATEGIC',
     '2027-06-30',
     'Klien terbesar di Jawa Timur. Kontrak memuat klausul penyesuaian tarif saat biaya BBM naik, dalam batas kontrak.',
     5200000, 2600, 500, -0.70, 30, TIMESTAMP '2026-12-01 00:00:00+00'),
    ('RT-04', 'Solo–Semarang', 'Kontainer', 'PT Mebel Jati Solo', 'STANDARD',
     '2027-12-31',
     'Klien terbiasa menerima penyesuaian tarif kecil setiap tahun.',
     1900000, 2200, 500, -1.30, 80, TIMESTAMP '2026-12-01 00:00:00+00'),
    ('RT-05', 'Bekasi–Cikarang/Karawang', 'Kontrak Pabrik', 'PT Plastindo Karawang', 'STRATEGIC',
     '2027-02-01',
     'Klien sedang membuka tender vendor untuk kontrak periode berikutnya. Pengadaan klien meminta tarif tidak berubah sampai tender selesai.',
     1500000, 2000, 400, -1.40, 100, TIMESTAMP '2026-12-01 00:00:00+00'),
    ('RT-06', 'Semarang–Yogyakarta', 'Distribusi Ritel', 'PT Ritel Sembako Mataram', 'STANDARD',
     '2027-08-31',
     'Distribusi ritel harian. Tidak ada isu hubungan.',
     1650000, 2300, 500, -1.00, 70, TIMESTAMP '2026-12-01 00:00:00+00')
  ON CONFLICT (route_id) DO UPDATE SET
    route_name = EXCLUDED.route_name,
    service_type = EXCLUDED.service_type,
    client_name = EXCLUDED.client_name,
    client_tier = EXCLUDED.client_tier,
    contract_renewal_date = EXCLUDED.contract_renewal_date,
    relationship_notes = EXCLUDED.relationship_notes,
    current_freight_rate = EXCLUDED.current_freight_rate,
    min_margin_bp = EXCLUDED.min_margin_bp,
    max_rate_increase_bp = EXCLUDED.max_rate_increase_bp,
    price_elasticity = EXCLUDED.price_elasticity,
    monthly_trips_baseline = EXCLUDED.monthly_trips_baseline,
    updated_at = EXCLUDED.updated_at;

  -- route_costs: pola seed (hapus lalu sisip ulang) — KHUSUS reset demo
  DELETE FROM public.route_costs
  WHERE route_id IN ('RT-01', 'RT-02', 'RT-03', 'RT-04', 'RT-05', 'RT-06');

  INSERT INTO public.route_costs (
    route_id, base_fuel_cost, toll_and_port_cost,
    driver_and_maintenance_cost, other_variable_cost,
    is_active, effective_date
  ) VALUES
    ('RT-01', 1350000, 650000, 1100000, 150000, true, DATE '2026-12-01'),
    ('RT-02',  750000, 420000,  780000, 100000, true, DATE '2026-12-01'),
    ('RT-03', 1650000, 500000, 1350000, 200000, true, DATE '2026-12-01'),
    ('RT-04',  480000, 220000,  620000,  80000, true, DATE '2026-12-01'),
    ('RT-05',  350000, 180000,  520000,  70000, true, DATE '2026-12-01'),
    ('RT-06',  420000, 150000,  580000,  75000, true, DATE '2026-12-01');

  -- staging PENDING_APPROVAL menjadi CANCELLED (PRD 8.8)
  UPDATE public.rate_staging
  SET status = 'CANCELLED', resolved_at = now()
  WHERE status = 'PENDING_APPROVAL';
  GET DIAGNOSTICS v_cancelled = ROW_COUNT;

  -- Lepaskan lock RUNNING (PRD 8.8): tandai FAILED agar simulasi baru bisa jalan.
  -- (Interpretasi: PRD tidak menentukan status akhirnya; FAILED + kode
  --  RESET_DEMO dipilih agar trace tetap jelas. Sampaikan ke reviewer bila
  --  kurang sesuai.)
  UPDATE public.agent_runs
  SET status = 'FAILED', error_code = 'RESET_DEMO', finished_at = now()
  WHERE status = 'RUNNING';
  GET DIAGNOSTICS v_released = ROW_COUNT;

  RETURN jsonb_build_object(
    'result', 'OK',
    'routes_reset', 6,
    'staging_cancelled', v_cancelled,
    'runs_released', v_released
  );
END;
$$;

-- ===========================================================================
-- 4) hit_rate_limit (PRD 8.7) — atomik via INSERT ... ON CONFLICT DO UPDATE
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.hit_rate_limit(
  p_key            TEXT,
  p_window_seconds INTEGER,
  p_max            INTEGER
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_window_start TIMESTAMPTZ;
  v_count        INTEGER;
BEGIN
  IF p_key IS NULL OR length(p_key) = 0 OR length(p_key) > 128 THEN
    RAISE EXCEPTION 'INVALID_RATE_LIMIT_KEY';
  END IF;
  IF p_window_seconds IS NULL OR p_window_seconds <= 0
     OR p_max IS NULL OR p_max <= 0 THEN
    RAISE EXCEPTION 'INVALID_RATE_LIMIT_ARGS';
  END IF;

  -- Awal jendela = batas bawah epoch terhadap panjang jendela (jendela tetap)
  v_window_start := to_timestamp(
    floor(extract(epoch FROM now()) / p_window_seconds) * p_window_seconds);

  INSERT INTO public.rate_limits (key, window_start, count)
  VALUES (p_key, v_window_start, 1)
  ON CONFLICT (key, window_start)
  DO UPDATE SET count = public.rate_limits.count + 1
  RETURNING count INTO v_count;

  RETURN v_count <= p_max;
END;
$$;
