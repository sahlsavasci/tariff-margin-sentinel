import { describe, expect, it } from 'vitest';

import {
  formatBp,
  formatDateTime,
  formatDurationMs,
  formatPercent,
  formatRupiah,
  formatRupiahCompact,
  formatSignedBp,
  formatSignedPercent,
  formatTrips,
  parseRupiahInput,
} from './format';

// Contoh tampilan diambil dari PRD Bagian 11 dan Lampiran A.

describe('formatRupiah', () => {
  it('memakai titik pemisah ribuan tanpa spasi (PRD 11: Rp4.725.000)', () => {
    expect(formatRupiah(4725000)).toBe('Rp4.725.000');
    expect(formatRupiah(247750000)).toBe('Rp247.750.000');
    expect(formatRupiah(0)).toBe('Rp0');
  });

  it('negatif diberi tanda di depan', () => {
    expect(formatRupiah(-1573733)).toBe('-Rp1.573.733');
  });
});

describe('formatRupiahCompact', () => {
  it('juta, miliar, ribu', () => {
    expect(formatRupiahCompact(42528000)).toBe('Rp42,5 jt');
    expect(formatRupiahCompact(1250000000)).toBe('Rp1,3 M');
    expect(formatRupiahCompact(950000)).toBe('Rp950 rb');
    expect(formatRupiahCompact(500)).toBe('Rp500');
  });
});

describe('persen', () => {
  it('persen desimal dari API (PRD 11: 23,44%)', () => {
    expect(formatPercent(23.44)).toBe('23,44%');
    expect(formatPercent(26.8, 1)).toBe('26,8%');
  });

  it('basis poin dari DB', () => {
    expect(formatBp(2500)).toBe('25,00%');
    expect(formatBp(2344)).toBe('23,44%');
  });

  it('perubahan tarif bertanda', () => {
    expect(formatSignedPercent(5)).toBe('+5,00%');
    expect(formatSignedPercent(0)).toBe('0,00%');
    expect(formatSignedPercent(-1.5)).toBe('-1,50%');
    expect(formatSignedBp(720)).toBe('+7,20%');
  });
});

describe('formatTrips', () => {
  it('1 desimal (PRD 7.1)', () => {
    expect(formatTrips(38.4)).toBe('38,4');
    expect(formatTrips(24.1254)).toBe('24,1');
    expect(formatTrips(100)).toBe('100,0');
  });
});

describe('parseRupiahInput (Adjust Tarif, PRD 11)', () => {
  it('menerima titik pemisah ribuan dan awalan Rp', () => {
    expect(parseRupiahInput('4.770.000')).toBe(4770000);
    expect(parseRupiahInput('Rp4.770.000')).toBe(4770000);
    expect(parseRupiahInput('Rp 4.770.000')).toBe(4770000);
    expect(parseRupiahInput(' 4770000 ')).toBe(4770000);
  });

  it('menolak desimal, huruf, kosong, nol, dan pengelompokan salah', () => {
    expect(parseRupiahInput('4.770.000,50')).toBeNull();
    expect(parseRupiahInput('4,77 jt')).toBeNull();
    expect(parseRupiahInput('')).toBeNull();
    expect(parseRupiahInput('0')).toBeNull();
    expect(parseRupiahInput('47.70.000')).toBeNull();
    expect(parseRupiahInput('-4.770.000')).toBeNull();
  });
});

describe('waktu dan durasi', () => {
  it('WIB, bukan zona waktu server', () => {
    expect(formatDateTime('2026-12-27T03:15:00Z')).toBe('27 Des 2026, 10.15 WIB');
    expect(formatDateTime('2026-12-31T17:05:00Z')).toBe('1 Jan 2027, 00.05 WIB');
  });

  it('durasi run agen', () => {
    expect(formatDurationMs(18420)).toBe('18,4 dtk');
  });
});
