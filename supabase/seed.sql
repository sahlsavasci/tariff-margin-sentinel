-- Tariff & Margin Sentinel: seed data, 6 routes (PRD v1.8 Section 10.1)
-- Owner: Sahl. Table and column names follow PRD Section 8.1 and 8.2.
-- Run AFTER the migrations in supabase/migrations/ (tables, triggers, RPCs).
-- Idempotent: safe to run more than once. It restores only routes and route_costs.
-- Money = integer Rupiah. Percent = integer basis points (2500 = 25.00%).
-- All client names and notes are fictional synthetic data.

BEGIN;

INSERT INTO routes (
  route_id, route_name, service_type, client_name, client_tier,
  contract_renewal_date, relationship_notes, current_freight_rate,
  min_margin_bp, max_rate_increase_bp, price_elasticity,
  monthly_trips_baseline, updated_at
) VALUES
  ('RT-01', 'Semarang–Surabaya', 'FTL', 'PT Baja Pantura Logam', 'STANDARD',
   '2027-06-30',
   'Klien FTL lama, sensitif harga, membandingkan penawaran dua vendor lain setiap kuartal.',
   4500000, 2500, 500, -0.80, 40, now()),
  ('RT-02', 'Jakarta–Bandung', 'LTL/Box', 'CV Kirim Kilat Priangan', 'STANDARD',
   '2027-09-30',
   'Pengiriman LTL rutin untuk gudang e-commerce. Tidak ada isu hubungan.',
   2800000, 2400, 500, -1.10, 60, now()),
  ('RT-03', 'Surabaya–Banyuwangi', 'FTL', 'PT Agro Ujung Timur', 'STRATEGIC',
   '2027-06-30',
   'Klien terbesar di Jawa Timur. Kontrak memuat klausul penyesuaian tarif saat biaya BBM naik, dalam batas kontrak.',
   5200000, 2600, 500, -0.70, 30, now()),
  ('RT-04', 'Solo–Semarang', 'Kontainer', 'PT Mebel Jati Solo', 'STANDARD',
   '2027-12-31',
   'Klien terbiasa menerima penyesuaian tarif kecil setiap tahun.',
   1900000, 2200, 500, -1.30, 80, now()),
  ('RT-05', 'Bekasi–Cikarang/Karawang', 'Kontrak Pabrik', 'PT Plastindo Karawang', 'STRATEGIC',
   '2027-02-01',
   'Klien sedang membuka tender vendor untuk kontrak periode berikutnya. Pengadaan klien meminta tarif tidak berubah sampai tender selesai.',
   1500000, 2000, 400, -1.40, 100, now()),
  ('RT-06', 'Semarang–Yogyakarta', 'Distribusi Ritel', 'PT Ritel Sembako Mataram', 'STANDARD',
   '2027-08-31',
   'Distribusi ritel harian. Tidak ada isu hubungan.',
   1650000, 2300, 500, -1.00, 70, now())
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
  updated_at = now();

-- One active cost row per route (UNIQUE (route_id) WHERE is_active).
-- effective_date: PRD 8.2 tidak menyebut nilainya. Ditetapkan Sahl (pemilik seed.sql)
-- sebagai tanggal tetap 2026-12-01 agar hasil seed sama setiap kali dijalankan
-- dan setelah reset_demo(). Mengubahnya tidak mengubah rumus atau golden values.
DELETE FROM route_costs
WHERE route_id IN ('RT-01', 'RT-02', 'RT-03', 'RT-04', 'RT-05', 'RT-06');

INSERT INTO route_costs (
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

COMMIT;
