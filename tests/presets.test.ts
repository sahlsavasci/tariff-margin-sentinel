import { expect, it } from "vitest";
import { PRESETS } from "@/components/dashboard/presets";

// Disalin dari PRD Bagian 6 langkah 1.
it("tiga preset berurutan dengan instruksi persis PRD", () => {
  expect(PRESETS.map((p) => [p.id, p.instruction])).toEqual([
    ["preset-1", "Solar naik 20% dan tol naik 15% di semua rute. Pilihkan strategi tarif teraman."],
    ["preset-2", "Solar naik 10% untuk rute FTL saja."],
    ["preset-3", "Biaya kru dan perawatan naik 8% di semua rute."],
  ]);
});
