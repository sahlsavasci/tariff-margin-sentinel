import { describe, expect, it } from "vitest";
import { formatInteger, formatPercent, formatRupiah, formatTrips } from "@/lib/format";

const hasSpace = (text: string) => /[  ]/.test(text);

describe("formatRupiah", () => {
  it("menulis Rp tanpa spasi dengan titik ribuan", () => {
    expect(formatRupiah(4725000)).toBe("Rp4.725.000");
    expect(formatRupiah(247750000)).toBe("Rp247.750.000");
    expect(formatRupiah(0)).toBe("Rp0");
  });

  it("tidak memuat spasi biasa maupun U+00A0", () => {
    expect(hasSpace(formatRupiah(4725000))).toBe(false);
  });

  it("positive control: pemeriksa spasi menangkap format bawaan Intl", () => {
    expect(hasSpace("Rp 4.725.000")).toBe(true);
  });
});

describe("formatPercent", () => {
  it("memakai koma desimal dengan jumlah desimal tetap", () => {
    expect(formatPercent(23.44)).toBe("23,44%");
    expect(formatPercent(25)).toBe("25,00%");
    expect(formatPercent(26.8, 1)).toBe("26,8%");
  });
});

describe("formatTrips", () => {
  it("selalu satu desimal", () => {
    expect(formatTrips(38.4)).toBe("38,4");
    expect(formatTrips(24.1254)).toBe("24,1");
    expect(formatTrips(40)).toBe("40,0");
  });
});

describe("formatInteger", () => {
  it("memakai titik ribuan", () => {
    expect(formatInteger(6)).toBe("6");
    expect(formatInteger(1250)).toBe("1.250");
  });
});
