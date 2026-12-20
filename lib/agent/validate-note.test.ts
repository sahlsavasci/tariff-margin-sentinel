import { describe, expect, it } from 'vitest';
import {
  NEUTRAL_AGENT_NOTE,
  validateAgentNote,
  validateSummaryNote,
} from './validate-note';

const ok = (t: string) => validateAgentNote(t).ok;
const reason = (t: string) => {
  const r = validateAgentNote(t);
  return r.ok ? null : r.reason;
};

describe('validateAgentNote: diterima', () => {
  it('menerima kata biasa yang mengandung "rp" sebagai potongan kata', () => {
    expect(ok('Klien berpotensi pindah vendor sehingga kami terpaksa menahan tarif.')).toBe(true);
  });
  it('menerima "berpotensi" saja', () => {
    expect(ok('Perubahan ini berpotensi mengganggu proses tender klien.')).toBe(true);
  });
  it('menerima "terpaksa" saja', () => {
    expect(ok('Perusahaan terpaksa menunda penyesuaian sampai tender selesai.')).toBe(true);
  });
  it('menerima token RT-05 dan nama opsi', () => {
    expect(
      ok('RT-05 memakai HOLD_CURRENT menggantikan FULL_RECOVERY karena klien sedang tender.'),
    ).toBe(true);
    expect(ok('RT-01 tetap CONTRACT_CAPPED sesuai kebijakan default dan batas kontrak.')).toBe(true);
  });
});

describe('validateAgentNote: ditolak', () => {
  it('menolak tanda persen dan digit', () => {
    expect(reason('Naikkan tarif sebesar 5% agar margin pulih kembali segera.')).toBe('CONTAINS_DIGIT');
    expect(ok('Ada kenaikan lima % pada tarif untuk klien ini saja ya.')).toBe(false);
  });
  it('menolak "lima persen" tanpa digit', () => {
    expect(reason('Sebaiknya naikkan lima persen saja untuk klien ini nanti.')).toBe(
      'CONTAINS_MONEY_OR_PERCENT_WORD',
    );
  });
  it('menolak "Rp" sebagai kata utuh, tanpa memandang huruf besar/kecil', () => {
    expect(reason('Tarif baru sekitar Rp saja sudah cukup untuk klien ini.')).toBe(
      'CONTAINS_MONEY_OR_PERCENT_WORD',
    );
    expect(ok('tarif baru sekitar rp saja sudah cukup untuk klien ini.')).toBe(false);
  });
  it.each(['persentase', 'rupiah', 'ribu', 'ribuan', 'juta', 'jutaan', 'miliar'])(
    'menolak kata "%s"',
    (word) => {
      expect(ok(`Sebutkan nilainya dalam ${word} ketika bernegosiasi dengan klien.`)).toBe(false);
    },
  );
  it('menolak digit di luar token RT dan nama opsi', () => {
    expect(reason('RT-05 ditahan selama 3 bulan sampai tender klien selesai.')).toBe('CONTAINS_DIGIT');
    expect(reason('RT-5 ditahan sampai tender klien selesai dilaksanakan.')).toBe('CONTAINS_DIGIT');
  });
});

describe('validateAgentNote: panjang', () => {
  it('menolak teks kurang dari 20 karakter', () => {
    expect(reason('Terlalu pendek')).toBe('TOO_SHORT');
  });
  it('menolak teks lebih dari 400 karakter', () => {
    expect(reason('a'.repeat(401))).toBe('TOO_LONG');
  });
  it('menerima tepat 20 dan 400 karakter', () => {
    expect(ok('a'.repeat(20))).toBe(true);
    expect(ok('a'.repeat(400))).toBe(true);
  });
});

describe('validateSummaryNote', () => {
  it('menerima sampai 600 karakter dan menolak 601', () => {
    expect(validateSummaryNote('a'.repeat(600)).ok).toBe(true);
    expect(validateSummaryNote('a'.repeat(601)).ok).toBe(false);
  });
  it('memakai aturan tanpa angka yang sama', () => {
    expect(validateSummaryNote('Ringkasan: enam rute dievaluasi, tarif naik 5 persen.').ok).toBe(false);
  });
});

describe('NEUTRAL_AGENT_NOTE', () => {
  it('lolos validator', () => {
    expect(validateAgentNote(NEUTRAL_AGENT_NOTE).ok).toBe(true);
  });
});
