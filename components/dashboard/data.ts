import routesFixture from "@/fixtures/routes.json";

// SEMENTARA: diganti z.infer dari lib/schemas.ts setelah skema response
// GET /api/routes ada (milik Dzulqarnain).
export type RoutesResponse = typeof routesFixture;
export type Kpis = RoutesResponse["kpis"];
export type RouteRow = RoutesResponse["routes"][number];

// Di F7 isinya diganti fetch ke /api/routes; komponen tidak ikut berubah.
export function getDashboardData(): RoutesResponse {
  return routesFixture;
}
