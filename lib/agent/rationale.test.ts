import { describe, expect, it } from 'vitest';

import { baselineResults } from './cp2-test-fixtures';
import { buildRationaleTemplate, defaultRationaleFormatter } from './rationale';

const results = baselineResults();
const route = (id: string) => {
  const found = results.routes.find((item) => item.evaluation.route_id === id);
  if (!found) throw new Error(`Fixture ${id} tidak ada`);
  return found;
};

describe('defaultRationaleFormatter (kompatibel lib/format.ts id-ID)', () => {
  it('memformat rupiah, persen, dan trip', () => {
    expect(defaultRationaleFormatter.rupiah(4725000)).toBe('Rp4.725.000');
    expect(defaultRationaleFormatter.rupiah(-1573733)).toBe('-Rp1.573.733');
    expect(defaultRationaleFormatter.percentFromBp(2344)).toBe('23,44%');
    expect(defaultRationaleFormatter.signedPercentFromBp(500)).toBe('+5,00%');
    expect(defaultRationaleFormatter.signedPercentFromBp(0)).toBe('0,00%');
    expect(defaultRationaleFormatter.trips(38.4)).toBe('38,4');
  });
});

describe('buildRationaleTemplate — contoh PRD 7.4', () => {
  it('RT-01 default CONTRACT_CAPPED sama persis dengan contoh PRD', () => {
    const rt01 = route('RT-01');
    const template = buildRationaleTemplate({
      evaluation: rt01.evaluation,
      selectedOption: 'CONTRACT_CAPPED',
      oldRate: rt01.old_rate,
      minMarginBp: rt01.min_margin_bp,
      maxRateIncreaseBp: rt01.max_rate_increase_bp,
    });
    expect(template).toBe(
      'Rekomendasi CONTRACT_CAPPED: tarif Rp4.725.000 (+5,00%). Margin 23,44% (target 25,00%). ' +
        'Proyeksi 38,4 trip/bulan, laba kotor Rp42.528.000/bulan, dibanding Rp35.300.000 bila tarif ditahan. ' +
        'FULL_RECOVERY (Rp4.824.000, +7,20%) melewati batas kontrak 5,00% dan menurunkan laba menjadi Rp29.107.343/bulan.',
    );
  });

  it('RT-05 override HOLD_CURRENT sama persis dengan contoh PRD', () => {
    const rt05 = route('RT-05');
    const template = buildRationaleTemplate({
      evaluation: rt05.evaluation,
      selectedOption: 'HOLD_CURRENT',
      oldRate: rt05.old_rate,
      minMarginBp: rt05.min_margin_bp,
      maxRateIncreaseBp: rt05.max_rate_increase_bp,
    });
    expect(template).toBe(
      'Agen memilih HOLD_CURRENT menggantikan default FULL_RECOVERY. Tarif tetap Rp1.500.000. ' +
        'Margin 18,87% (target 20,00%). Laba kotor Rp28.300.000/bulan, dibanding Rp29.873.733/bulan pada FULL_RECOVERY (selisih Rp1.573.733/bulan).',
    );
  });

  it('RT-04 default FULL_RECOVERY tanpa opsi melewati cap memakai pembanding HOLD_CURRENT', () => {
    const rt04 = route('RT-04');
    const template = buildRationaleTemplate({
      evaluation: rt04.evaluation,
      selectedOption: 'FULL_RECOVERY',
      oldRate: rt04.old_rate,
      minMarginBp: rt04.min_margin_bp,
      maxRateIncreaseBp: rt04.max_rate_increase_bp,
    });
    expect(template).toContain('Rekomendasi FULL_RECOVERY: tarif Rp1.961.000 (+3,21%).');
    expect(template).toContain('Margin 22,03% (target 22,00%).');
    expect(template).not.toContain('melewati batas kontrak');
    expect(template).toContain('HOLD_CURRENT (Rp1.900.000)');
  });
});
