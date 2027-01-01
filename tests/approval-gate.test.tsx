import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApprovalGate } from "@/components/dashboard/approval-gate";
import { getDashboardData, getPendingStaging } from "@/components/dashboard/data";
import { OPTION_LABELS, RISK_LABELS } from "@/components/dashboard/staging-labels";
import { OPTION_CODES, RISK_REASON_CODES } from "@/lib/schemas";

const { routes } = getDashboardData();
const staging = getPendingStaging();
const render = (items = staging) => renderToStaticMarkup(<ApprovalGate staging={items} routes={routes} />);
const html = render();
const cards = html.split("<article").slice(1);

describe("ApprovalGate", () => {
  it("AC-02: 2 risiko rendah di atas, 4 kartu perlu tinjauan di bawah", () => {
    const low = html.slice(0, html.indexOf("<article"));
    for (const text of ["RT-04", "RT-06", "Rp1.961.000", "Rp1.730.000", "Approve Semua Low-Risk"]) {
      expect(low).toContain(text);
    }
    expect(cards.map((card) => card.match(/RT-\d{2}/)?.[0])).toEqual(["RT-01", "RT-02", "RT-03", "RT-05"]);
  });

  it("setiap kartu punya ikon dan label Perlu Tinjauan, alasan, dan tiga aksi", () => {
    cards.forEach((card, i) => {
      expect(card).toMatch(/<svg[^>]*aria-hidden="true"[^>]*>.*?<\/svg>Perlu Tinjauan/);
      const item = staging.filter((s) => s.risk_level === "HIGH_RISK")[i];
      for (const reason of item.risk_reasons) expect(card).toContain(RISK_LABELS[reason]);
      for (const label of ["Approve", "Adjust Tarif", "Reject"]) expect(card).toContain(`>${label}</button>`);
    });
  });

  it("badge pilihan agen hanya di RT-05", () => {
    expect(cards.filter((card) => card.includes("Pilihan agen, bukan default"))).toEqual([cards[3]]);
  });

  it("catatan agen ditampilkan sebagai teks, bukan HTML", () => {
    const [first] = staging;
    const injected = render([{ ...first, agent_note: "<img src=x onerror=alert(1)>" }]);
    expect(injected).toContain("&lt;img src=x");
    expect(injected).not.toContain("<img");
  });

  it("tanpa usulan menampilkan keadaan kosong", () => {
    const empty = render([]);
    expect(empty).toContain("Belum ada usulan tarif yang menunggu persetujuan.");
    expect(empty).not.toContain("<article");
  });

  it("semua kode opsi dan risiko punya label", () => {
    expect(Object.keys(OPTION_LABELS)).toEqual([...OPTION_CODES]);
    expect(Object.keys(RISK_LABELS)).toEqual([...RISK_REASON_CODES]);
  });
});
