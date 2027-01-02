/** Golden Lampiran A.4 (PRD) dan aturan tarif final per aksi. */

import { describe, expect, it } from 'vitest';

import { adjustedRateError, computeFinalMetrics, finalRateFor } from './final-metrics';

const staging = {
  old_rate: 4_500_000,
  proposed_rate: 4_725_000,
  projected_cost_per_trip: 3_617_500,
  baseline_monthly_trips: 40,
  stressed_monthly_gross_profit: 35_300_000,
};
const route = { max_rate_increase_bp: 500, min_margin_bp: 2500, price_elasticity: -0.8 };

describe('computeFinalMetrics', () => {
  it('Adjust RT-01 ke Rp4.770.000 sesuai Lampiran A.4', () => {
    expect(computeFinalMetrics(4_770_000, staging, route)).toEqual({
      final_rate: 4_770_000,
      final_margin_bp: 2416,
      final_projected_trips: 26.656,
      final_monthly_gross_profit: 30_721_040,
      final_risk_reasons: [
        'EXCEEDS_CONTRACT_CAP',
        'RATE_CHANGE_EXCEEDS_5_PCT',
        'BELOW_MIN_MARGIN_TARGET',
        'PROFIT_WORSE_THAN_NO_ACTION',
      ],
    });
  });

  it('tarif usulan RT-01 menghasilkan angka yang sama dengan staging', () => {
    expect(computeFinalMetrics(4_725_000, staging, route)).toMatchObject({
      final_margin_bp: 2344,
      final_projected_trips: 38.4,
      final_monthly_gross_profit: 42_528_000,
      final_risk_reasons: ['BELOW_MIN_MARGIN_TARGET'],
    });
  });

  it('tarif lama (Reject) sama dengan skenario tanpa tindakan', () => {
    expect(computeFinalMetrics(4_500_000, staging, route)).toMatchObject({
      final_margin_bp: 1961,
      final_projected_trips: 40,
      final_monthly_gross_profit: 35_300_000,
    });
  });
});

describe('finalRateFor', () => {
  it('memilih tarif sesuai aksi', () => {
    expect(finalRateFor({ action: 'APPROVED' }, staging)).toBe(4_725_000);
    expect(finalRateFor({ action: 'ADJUSTED', adjusted_rate: 4_770_000 }, staging)).toBe(4_770_000);
    expect(finalRateFor({ action: 'REJECTED' }, staging)).toBe(4_500_000);
  });

  it('adjusted_rate diabaikan bila aksinya bukan ADJUSTED', () => {
    expect(finalRateFor({ action: 'APPROVED', adjusted_rate: 5_000_000 }, staging)).toBe(4_725_000);
  });
});

describe('adjustedRateError', () => {
  it('menolak tarif yang sama dengan atau di bawah biaya', () => {
    const atCost = { ...staging, projected_cost_per_trip: 3_617_000 };
    expect(adjustedRateError(3_617_000, atCost)).toMatch(/biaya/);
    expect(adjustedRateError(3_618_000, atCost)).toBeNull();
  });

  it('batas atas tepat 115% dari tarif lama', () => {
    expect(adjustedRateError(5_175_000, staging)).toBeNull();
    expect(adjustedRateError(5_176_000, staging)).toMatch(/115%/);
  });
});
