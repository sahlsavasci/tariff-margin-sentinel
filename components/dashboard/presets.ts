import type { SliderValues } from "./build-instruction";

type Preset = SliderValues & { id: string; label: string; instruction: string };

export const NO_SHOCKS = { fuel_pct: 0, toll_pct: 0, driver_maintenance_pct: 0, other_pct: 0 };

// Teks instruksi disalin persis dari PRD Bagian 6 langkah 1.
export const PRESETS: Preset[] = [
  {
    id: "preset-1",
    label: "Preset 1: Baseline",
    instruction: "Solar naik 20% dan tol naik 15% di semua rute. Pilihkan strategi tarif teraman.",
    shocks: { ...NO_SHOCKS, fuel_pct: 20, toll_pct: 15 },
    scope: "all",
  },
  {
    id: "preset-2",
    label: "Preset 2: Solar FTL",
    instruction: "Solar naik 10% untuk rute FTL saja.",
    shocks: { ...NO_SHOCKS, fuel_pct: 10 },
    scope: "ftl",
  },
  {
    id: "preset-3",
    label: "Preset 3: Kru dan Perawatan",
    instruction: "Biaya kru dan perawatan naik 8% di semua rute.",
    shocks: { ...NO_SHOCKS, driver_maintenance_pct: 8 },
    scope: "all",
  },
];
