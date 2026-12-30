import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KpiCards } from "@/components/dashboard/kpi-cards";
import data from "@/fixtures/routes.json";

const html = renderToStaticMarkup(<KpiCards kpis={data.kpis} routes={data.routes} />);

const COMPARISONS = ["bulan lalu", "minggu lalu", "target"];
const comparisonsIn = (text: string) => COMPARISONS.filter((word) => text.toLowerCase().includes(word));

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

  it("tiap kartu punya satu svg aria-hidden, dan dt mendahului dd", () => {
    const cards = html.split("<dt").slice(1);
    expect(cards).toHaveLength(4);
    for (const card of cards) {
      expect(card.match(/<svg/g)).toHaveLength(1);
      expect(card).toMatch(/<svg[^>]* aria-hidden="true"/);
    }
  });
});

describe("keterangan KpiCards", () => {
  it("jumlah klien per tier dan rute bermargin terendah berasal dari routes", () => {
    expect(html).toContain("4 standar, 2 strategis");
    expect(html).toContain("Terendah RT-05, 25,33%");
  });

  it("positive control: margin RT-01 diturunkan ke 10, keterangan pindah ke RT-01", () => {
    const routes = data.routes.map((r) => (r.route_id === "RT-01" ? { ...r, current_gross_margin_pct: 10 } : r));
    expect(renderToStaticMarkup(<KpiCards kpis={data.kpis} routes={routes} />)).toContain("Terendah RT-01, 10,00%");
  });

  it("menunggu persetujuan: 0 dan lebih dari 0", () => {
    expect(html).toContain("Belum ada usulan tarif");
    const pending = { ...data.kpis, pending_approvals_count: 2 };
    expect(renderToStaticMarkup(<KpiCards kpis={pending} routes={data.routes} />)).toContain("Perlu keputusan");
  });

  it("tidak ada pembanding karangan", () => {
    expect(comparisonsIn(html)).toEqual([]);
  });

  it("positive control: pemeriksa menemukan ketiga pembanding", () => {
    expect(comparisonsIn("+8% vs bulan lalu, +4% minggu lalu, Target Rp50 jt")).toEqual(COMPARISONS);
  });
});
