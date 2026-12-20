/**
 * Validator teks agen (`agent_note`, `summary_note`).
 * Pemilik: Sahl. Sumber aturan: docs/PRD.md Bagian 7.4 dan AGENTS.md Bagian 3.2.
 *
 * Fungsi murni, tanpa I/O. Dipakai oleh `create_staging_rate_proposal`
 * dan jalur fallback. Aturan tidak boleh diubah tanpa revisi PRD (Invariant 8).
 */

/** Nama opsi strategi; dihapus sebelum pemeriksaan angka (PRD 7.4). */
const OPTION_NAMES = ['FULL_RECOVERY', 'CONTRACT_CAPPED', 'HOLD_CURRENT'] as const;

/** Token ID rute, misalnya RT-05; dihapus sebelum pemeriksaan digit. */
const ROUTE_TOKEN = /RT-\d{2}/g;

/** Kata uang/persen. Pencocokan KATA UTUH dan tanpa memandang huruf besar/kecil. */
const FORBIDDEN_WORDS = /\b(persen|persentase|rupiah|rp|ribu|ribuan|juta|jutaan|miliar)\b/i;

export const AGENT_NOTE_LIMITS = { min: 20, max: 400 } as const;
export const SUMMARY_NOTE_LIMITS = { min: 20, max: 600 } as const;

export type NoteRejectReason =
  | 'TOO_SHORT'
  | 'TOO_LONG'
  | 'CONTAINS_DIGIT'
  | 'CONTAINS_PERCENT_SIGN'
  | 'CONTAINS_MONEY_OR_PERCENT_WORD';

export type NoteValidation =
  | { ok: true }
  | { ok: false; reason: NoteRejectReason; message: string };

export interface ValidateNoteOptions {
  min?: number;
  max?: number;
}

/**
 * Memvalidasi teks agen. Panjang dihitung dari teks asli;
 * digit, `%`, dan kata terlarang diperiksa setelah token `RT-\d{2}`
 * dan nama opsi dihapus.
 */
export function validateAgentNote(
  text: string,
  options: ValidateNoteOptions = {},
): NoteValidation {
  const min = options.min ?? AGENT_NOTE_LIMITS.min;
  const max = options.max ?? AGENT_NOTE_LIMITS.max;

  if (text.length < min) {
    return { ok: false, reason: 'TOO_SHORT', message: `Teks minimal ${min} karakter.` };
  }
  if (text.length > max) {
    return { ok: false, reason: 'TOO_LONG', message: `Teks maksimal ${max} karakter.` };
  }

  let stripped = text.replace(ROUTE_TOKEN, ' ');
  for (const name of OPTION_NAMES) {
    stripped = stripped.split(name).join(' ');
  }

  if (/\d/.test(stripped)) {
    return {
      ok: false,
      reason: 'CONTAINS_DIGIT',
      message: 'Teks tidak boleh memuat angka. Angka ditambahkan oleh sistem.',
    };
  }
  if (stripped.includes('%')) {
    return {
      ok: false,
      reason: 'CONTAINS_PERCENT_SIGN',
      message: 'Teks tidak boleh memuat tanda persen.',
    };
  }
  if (FORBIDDEN_WORDS.test(stripped)) {
    return {
      ok: false,
      reason: 'CONTAINS_MONEY_OR_PERCENT_WORD',
      message: 'Teks tidak boleh menyebut besaran uang atau persen, termasuk dalam kata.',
    };
  }
  return { ok: true };
}

/** `summary_note`: aturan sama, batas panjang 20–600. */
export function validateSummaryNote(text: string): NoteValidation {
  return validateAgentNote(text, SUMMARY_NOTE_LIMITS);
}

/**
 * Kalimat netral pengganti bila validasi gagal dua kali
 * (server menyetel `agent_note_rejected = true`). DRAF: redaksi menunggu
 * persetujuan Sahl; harus tetap lolos validator (diuji).
 */
export const NEUTRAL_AGENT_NOTE =
  'Catatan agen tidak ditampilkan karena tidak lolos validasi. Tinjau rincian pada rasional di atas sebelum memutuskan.';
