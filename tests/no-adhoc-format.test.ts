import { describe, expect, it } from "vitest";
import { uiSources } from "./source-files";

const FORBIDDEN = ["Intl.NumberFormat", "toLocaleString", ".toFixed("];
const adhocFormats = (text: string) => FORBIDDEN.filter((pattern) => text.includes(pattern));

describe("format angka hanya lewat lib/format.ts", () => {
  it("tidak ada format ad-hoc di app/ dan components/", () => {
    const sources = uiSources();
    expect(sources.map((s) => s.path)).toContain("components/dashboard/route-table.tsx");
    expect(sources.filter((s) => adhocFormats(s.text).length > 0).map((s) => s.path)).toEqual([]);
  });

  it("positive control: pemindai mendeteksi ketiga pola", () => {
    expect(adhocFormats("new Intl.NumberFormat('id-ID').format(1)")).toEqual(["Intl.NumberFormat"]);
    expect(adhocFormats("(1).toLocaleString('id-ID')")).toEqual(["toLocaleString"]);
    expect(adhocFormats("x.toFixed(2)")).toEqual([".toFixed("]);
  });
});
