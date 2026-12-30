import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// PRD 4.1: Vercel Cron memanggil /api/cron/daily setiap hari 00.05 WIB (5 17 * * * UTC).
// Vercel mengirim header Authorization: Bearer <CRON_SECRET> bila env CRON_SECRET diisi.
const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as {
  crons: { path: string; schedule: string }[];
};

describe("vercel.json", () => {
  it("tepat satu cron harian sesuai PRD 4.1", () => {
    expect(config.crons).toEqual([{ path: "/api/cron/daily", schedule: "5 17 * * *" }]);
  });
});
