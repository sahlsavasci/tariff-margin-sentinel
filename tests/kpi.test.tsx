import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KpiCards } from "@/components/dashboard/kpi-cards";
import data from "@/fixtures/routes.json";

const html = renderToStaticMarkup(<KpiCards kpis={data.kpis} />);

describe("KpiCards", () => {
  it("menampilkan nilai persis AC-01", () => {
    expect(html).toContain(">6</dd>");
    expect(html).toContain("Rp247.750.000");
    expect(html).toContain("26,8%");
    expect(html).toContain(">0</dd>");
  });

  it("menampilkan keempat label", () => {
    for (const label of ["Total Rute", "Rata-rata Margin Kotor", "Laba Kotor Bulanan", "Menunggu Persetujuan"]) {
      expect(html).toContain(label);
    }
  });
});
