/**
 * lib/format.ts — format angka untuk TAMPILAN saja (PRD Bagian 11).
 * Pemilik: Sahl (dipindah dari Array, 27 Des 2026).
 *
 * Tidak ada rumus bisnis di sini (AGENTS.md Bagian 2, invariant 3): margin,
 * tarif, trip, dan laba dihitung di lib/calc, file ini hanya mengubah angka
 * yang sudah jadi menjadi teks Bahasa Indonesia (`id-ID`), misalnya
 * `Rp4.725.000`, `23,44%`, `+5,00%`, `38,4 trip`.
 */

const LOCALE = 'id-ID';
const TIME_ZONE = 'Asia/Jakarta';

const integerFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });

const fixedFormats = new Map<number, Intl.NumberFormat>();
function fixed(digits: number): Intl.NumberFormat {
  let format = fixedFormats.get(digits);
  if (!format) {
    format = new Intl.NumberFormat(LOCALE, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    fixedFormats.set(digits, format);
  }
  return format;
}

/** Integer Rupiah → `Rp4.725.000`; negatif → `-Rp1.573.733`. */
export function formatRupiah(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  return `${sign}Rp${integerFormat.format(Math.abs(amount))}`;
}

/** Rupiah ringkas untuk KPI dan sumbu kurva: `Rp42,5 jt`, `Rp1,2 M`, `Rp950 rb`. */
export function formatRupiahCompact(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  if (abs >= 1_000_000_000) return `${sign}Rp${fixed(1).format(abs / 1_000_000_000)} M`;
  if (abs >= 1_000_000) return `${sign}Rp${fixed(1).format(abs / 1_000_000)} jt`;
  if (abs >= 1_000) return `${sign}Rp${integerFormat.format(abs / 1_000)} rb`;
  return formatRupiah(amount);
}

/** Persen desimal dari API (`23.44`) → `23,44%`. */
export function formatPercent(pct: number, digits = 2): string {
  return `${fixed(digits).format(pct)}%`;
}

/** Perubahan persen bertanda (`5` → `+5,00%`, `0` → `0,00%`, `-1.5` → `-1,50%`). */
export function formatSignedPercent(pct: number, digits = 2): string {
  const sign = pct > 0 ? '+' : pct < 0 ? '-' : '';
  return `${sign}${fixed(digits).format(Math.abs(pct))}%`;
}

/** Basis poin dari DB/lib/calc (`2500`) → `25,00%`. */
export function formatBp(bp: number, digits = 2): string {
  return formatPercent(bp / 100, digits);
}

/** Basis poin bertanda (`500` → `+5,00%`). */
export function formatSignedBp(bp: number, digits = 2): string {
  return formatSignedPercent(bp / 100, digits);
}

/** Volume trip ditampilkan 1 desimal (PRD 7.1): `38.4` → `38,4`. */
export function formatTrips(trips: number): string {
  return fixed(1).format(trips);
}

/**
 * Input Rupiah dari kolom Adjust Tarif (PRD 11): menerima `4.770.000`,
 * `Rp4.770.000`, `Rp 4.770.000`, atau `4770000`. Mengembalikan integer,
 * atau `null` bila bukan bilangan bulat positif (misalnya ada koma desimal).
 * Aturan kelipatan Rp1.000 dan batas 115% divalidasi server dengan Zod.
 */
export function parseRupiahInput(input: string): number | null {
  const cleaned = input.trim().replace(/^rp\.?\s*/i, '');
  if (!/^\d{1,3}(\.\d{3})*$|^\d+$/.test(cleaned)) return null;
  const value = Number(cleaned.replaceAll('.', ''));
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

const dateTimeFormat = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: TIME_ZONE,
});

/** Waktu ISO (audit, run agen) → `27 Des 2026, 10.15 WIB`. */
export function formatDateTime(iso: string): string {
  const parts = dateTimeFormat.formatToParts(new Date(iso));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${get('day')} ${get('month')} ${get('year')}, ${get('hour')}.${get('minute')} WIB`;
}

/** Durasi run agen dalam milidetik → `18,4 dtk`. */
export function formatDurationMs(ms: number): string {
  return `${fixed(1).format(ms / 1000)} dtk`;
}

/** Bilangan bulat biasa (jumlah rute, langkah, karakter): `1250` → `1.250`. */
export function formatInteger(n: number): string {
  return integerFormat.format(n);
}
