import { formatPercent } from "@/lib/format";
import type { CostShockInput } from "@/lib/schemas";
import { PRESETS } from "./presets";

export type Scope = "all" | "ftl";
export type SliderValues = { shocks: CostShockInput; scope: Scope };

const PHRASES: [keyof CostShockInput, string][] = [
  ["fuel_pct", "solar naik"],
  ["toll_pct", "tol naik"],
  ["driver_maintenance_pct", "biaya kru dan perawatan naik"],
  ["other_pct", "biaya lain naik"],
];

const SCOPE_ENDINGS: Record<Scope, string> = {
  all: " di semua rute.",
  ftl: " untuk rute FTL saja.",
};

/** Menyusun teks instruksi dari nilai slider. Hanya teks, bukan kontrak baru ke server. */
export function buildInstruction(shocks: CostShockInput, scope: Scope): string {
  const parts = PHRASES.filter(([field]) => shocks[field] !== 0).map(
    // Skema mengizinkan satu desimal; tanpa cabang ini 12,5 diam-diam menjadi 13.
    ([field, phrase]) => `${phrase} ${formatPercent(shocks[field], Number.isInteger(shocks[field]) ? 0 : 1)}`,
  );
  if (parts.length === 0) return "";

  const list = parts.length < 3 ? parts.join(" dan ") : `${parts.slice(0, -1).join(", ")}, dan ${parts.at(-1)}`;
  return list[0].toUpperCase() + list.slice(1) + SCOPE_ENDINGS[scope];
}

/** Teks boleh disusun ulang slider hanya kalau bukan tulisan tangan. */
export function canRebuild(text: string, current: SliderValues): boolean {
  return (
    text === "" ||
    text === buildInstruction(current.shocks, current.scope) ||
    PRESETS.some((preset) => preset.instruction === text)
  );
}
