import routes from "@/fixtures/routes.json";
import type { Tag } from "./types";

// Nova Recruiter, cached: aggregate routes per jump, no names or companies.
// Searches are slow (over 60 s), so the demo never calls the MCP live.

export type Route = { id: string; role: string; count: number; why: string };
export type RouteSet = {
  searchId: number;
  query: string;
  total: string;
  sample: number;
  routes: Route[];
  stillInPrevious: { label: string; count: number };
};

export function getRoutes(tag: Tag): RouteSet | null {
  const all = routes.searches as Record<string, RouteSet>;
  return all[tag] ?? null;
}

export function getRoute(tag: Tag, routeId: string): Route | null {
  return getRoutes(tag)?.routes.find((r) => r.id === routeId) ?? null;
}
