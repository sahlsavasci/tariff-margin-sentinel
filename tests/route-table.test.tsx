import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RouteTable } from "@/components/dashboard/route-table";
import data from "@/fixtures/routes.json";

const html = renderToStaticMarkup(<RouteTable routes={data.routes} />);
const count = (needle: string) => html.split(needle).length - 1;

const NOTES_RT01 =
  "Klien FTL lama, sensitif harga, membandingkan penawaran dua vendor lain setiap kuartal.";

describe("RouteTable", () => {
  it("setiap rute muncul dua kali: di tabel dan di kartu", () => {
    for (const id of ["RT-01", "RT-02", "RT-03", "RT-04", "RT-05", "RT-06"]) {
      expect(count(id), id).toBe(2);
    }
  });

  it("menampilkan angka PRD 10.1 dan A.1", () => {
    for (const value of ["Rp4.500.000", "27,78%", "Rp1.500.000", "25,33%"]) {
      expect(html).toContain(value);
    }
  });

  it("tidak menampilkan relationship_notes", () => {
    expect(html).not.toContain(NOTES_RT01);
  });

  it("positive control: catatan RT-01 memang ada di fixture", () => {
    expect(data.routes[0].relationship_notes).toBe(NOTES_RT01);
  });
});
