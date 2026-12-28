/**
 * lib/calc/calc.test.ts — tes unit edge case rumus (PRD 7.1–7.5).
 * Pemilik: Dzulqarnain. Golden values ada di golden.test.ts (Lampiran A);
 * nilai golden tidak boleh diubah agar tes lulus.
 */

import { describe, expect, it } from 'vitest';

import {
  CHURN_FIXED_PENALTY,
  CHURN_PER_EXCESS_POINT,
  contractCappedRate,
  defaultOption,
  deterministicRiskReasons,
  exceedsContractCap,
  fullRecoveryRate,
  grossProfit,
  marginBp,
  percentToBasisPoints,
  projectedTrips,
  rateChangeBp,
  roundHalfUp,
  roundTripsForStorage,
  roundToThousand,
} from './index';

describe('roundHalfUp (PRD 7.1)', () => {
  it('membulatkan setengah ke atas', () => {
    expect(roundHalfUp(0.5)).toBe(1);
    expect(roundHalfUp(2.5)).toBe(3);
    expect(roundHalfUp(241254.4)).toBe(241254);
    expect(roundHalfUp(380664.9488)).toBe(380665);
  });

  it('membulatkan nilai negatif ke arah +∞ (setengah ke atas)', () => {
    expect(roundHalfUp(-0.5)).toBe(0);
    expect(roundHalfUp(-1.5)).toBe(-1);
  });
});

describe('percentToBasisPoints (PRD 4.1/7.1)', () => {
  it('mengonversi sekali di tepi', () => {
    expect(percentToBasisPoints(20)).toBe(2000);
    expect(percentToBasisPoints(15)).toBe(1500);
    expect(percentToBasisPoints(12.3)).toBe(1230);
    expect(percentToBasisPoints(-7.5)).toBe(-750);
    expect(percentToBasisPoints(0)).toBe(0);
  });
});

describe('roundToThousand (PRD 7.2)', () => {
  it('FULL_RECOVERY membulatkan ke atas ke kelipatan Rp1.000', () => {
    expect(roundToThousand(4823333.33, 'up')).toBe(4824000);
    expect(roundToThousand(4725000, 'up')).toBe(4725000); // tepat: tanpa +1000
  });

  it('CONTRACT_CAPPED membulatkan ke bawah ke kelipatan Rp1.000', () => {
    expect(roundToThousand(4725999, 'down')).toBe(4725000);
    expect(roundToThousand(4725000, 'down')).toBe(4725000); // tepat: tetap
  });
});

describe('kandidat tarif (PRD 7.2)', () => {
  it('T_A tepat kelipatan tidak kelebihan seribu', () => {
    // 3.000.000 × 10000 / (7500 × 1000) = 4000 persis → 4.000.000.
    expect(fullRecoveryRate(3000000, 2500)).toBe(4000000);
  });

  it('T_B tepat di cap kontrak tidak kelebihan seribu', () => {
    // 1.000.000 × 10500 / 10000 = 1.050.000 persis.
    expect(contractCappedRate(1000000, 500)).toBe(1050000);
  });
});

describe('exceedsContractCap — perkalian silang integer (PRD 7.2/7.5)', () => {
  it('persis di batas kontrak berarti TIDAK melewati', () => {
    expect(exceedsContractCap(4725000, 4500000, 500)).toBe(false);
    expect(exceedsContractCap(1560000, 1500000, 400)).toBe(false);
  });

  it('sedikit di atas batas terdeteksi tanpa float', () => {
    expect(exceedsContractCap(4726000, 4500000, 500)).toBe(true);
  });
});

describe('rateChangeBp dan marginBp', () => {
  it('ΔT dan GM dalam basis poin terbulatkan benar', () => {
    expect(rateChangeBp(4824000, 4500000)).toBe(720);
    expect(rateChangeBp(1732000, 1650000)).toBe(497); // 4,9697% → 497 bp
    expect(marginBp(4725000, 3617500)).toBe(2344); // 23,4392% → 2344 bp
    expect(marginBp(4824000, 3617500)).toBe(2501); // 25,0103% → 2501 bp
  });
});

describe('defaultOption (PRD 7.3)', () => {
  it('tidak pernah mengembalikan HOLD_CURRENT', () => {
    expect(defaultOption(4824000, 4500000, 500)).toBe('CONTRACT_CAPPED');
    expect(defaultOption(1961000, 1900000, 500)).toBe('FULL_RECOVERY');
  });
});

describe('projectedTrips — churn cliff (PRD 7.2)', () => {
  const rt01 = {
    current_freight_rate: 4500000,
    max_rate_increase_bp: 500,
    price_elasticity: -0.8,
    monthly_trips_baseline: 40,
  };

  it('lantai nol: Q tidak pernah negatif', () => {
    // RT-05, ΔT 25% → 1 − 1,4×0,25 = 0,65; penalti 0,25 + 0,05×20 = 1,25
    // → faktor negatif → Q harus 0, bukan negatif.
    const rt05 = {
      current_freight_rate: 1500000,
      max_rate_increase_bp: 400,
      price_elasticity: -1.4,
      monthly_trips_baseline: 100,
    };
    expect(projectedTrips(rt05, 1875000)).toBe(0);
  });

  it('penalti hanya berlaku bila melewati batas kontrak', () => {
    // RT-01 opsi B: ΔT persis 5% → tanpa penalti, Q = 38,4.
    expect(projectedTrips(rt01, 4725000)).toBeCloseTo(38.4, 9);
    // RT-01 opsi A: ΔT 7,2% → dengan penalti, Q = 24,12544.
    expect(projectedTrips(rt01, 4824000)).toBeCloseTo(24.12544, 9);
  });

  it('konstanta penalti mengikuti PRD 7.2', () => {
    expect(CHURN_FIXED_PENALTY).toBe(0.25);
    expect(CHURN_PER_EXCESS_POINT).toBe(0.05);
  });
});

describe('roundTripsForStorage (PRD 7.1)', () => {
  it('menyimpan 4 desimal', () => {
    expect(roundTripsForStorage(24.12544)).toBe(24.1254);
    expect(roundTripsForStorage(38.06649488)).toBe(38.0665);
    expect(roundTripsForStorage(40)).toBe(40);
  });
});

describe('grossProfit (PRD 7.2)', () => {
  it('menghitung dari Q mentah, bukan Q tersimpan (PRD 7.1)', () => {
    const profitFromRaw = grossProfit(4824000, 3617500, 24.12544);
    const profitFromStored = grossProfit(4824000, 3617500, 24.1254);
    expect(profitFromRaw).toBe(29107343);
    expect(profitFromStored).not.toBe(profitFromRaw); // 29.107.312 — jangan sampai sama
  });
});

describe('deterministicRiskReasons (PRD 7.5)', () => {
  const base = {
    old_rate: 4500000,
    cap_bp: 500,
    min_margin_bp: 2500,
    cost_per_trip: 3617500,
    stressed_monthly_gross_profit: 35300000,
  };

  it('WORSE tidak berlaku bila laba sama dengan kondisi tertekan', () => {
    // RT-01 opsi H: laba = Π_tertekan → hanya MIN.
    const reasons = deterministicRiskReasons({
      ...base,
      rate: 4500000,
      monthly_gross_profit: 35300000,
    });
    expect(reasons).toEqual(['BELOW_MIN_MARGIN_TARGET']);
  });

  it('urutan flag mengikuti tabel PRD 7.5', () => {
    const reasons = deterministicRiskReasons({
      ...base,
      rate: 4770000,
      monthly_gross_profit: 30721040,
    });
    expect(reasons).toEqual([
      'EXCEEDS_CONTRACT_CAP',
      'RATE_CHANGE_EXCEEDS_5_PCT',
      'BELOW_MIN_MARGIN_TARGET',
      'PROFIT_WORSE_THAN_NO_ACTION',
    ]);
  });
});
