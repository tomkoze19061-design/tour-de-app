import { db } from "@/lib/db";

export type MapStop = {
  id: number;
  name: string;
  x: number;
  y: number;
  is_transfer: boolean;
};

export type StopWithoutCoordinates = { id: number; name: string };
export type MapRoute = {
  id: number;
  direction: "outbound" | "inbound";
  stop_ids: number[];
};
export type MapLine = {
  id: number;
  number: string;
  name: string;
  color: string;
  routes: MapRoute[];
};
export type MapData = {
  stops: MapStop[];
  stops_without_coordinates: StopWithoutCoordinates[];
  lines: MapLine[];
};

type StopRow = { id: number; name: string; x: number | null; y: number | null; line_count: number };
type LineRow = Omit<MapLine, "routes">;
type RouteRow = { id: number; line_id: number; direction: "outbound" | "inbound" };
type RouteStopRow = { route_id: number; stop_id: number };

// Data načítáme přímo z databáze při každém požadavku, takže změny
// provedené v administraci jsou na mapě hned vidět.
export function getMapData(): MapData {
  const stopRows = db.prepare(`
    SELECT s.id, s.name, s.map_x AS x, s.map_y AS y,
      (SELECT COUNT(DISTINCT r.line_id)
       FROM route_stops rs
       JOIN routes r ON r.id = rs.route_id
       WHERE rs.stop_id = s.id) AS line_count
    FROM stops s
    ORDER BY s.name, s.id
  `).all() as StopRow[];

  const stops: MapStop[] = [];
  const stops_without_coordinates: StopWithoutCoordinates[] = [];
  for (const stop of stopRows) {
    if (stop.x === null || stop.y === null) {
      stops_without_coordinates.push({ id: stop.id, name: stop.name });
    } else {
      stops.push({
        id: stop.id,
        name: stop.name,
        x: stop.x,
        y: stop.y,
        is_transfer: stop.line_count >= 2,
      });
    }
  }

  const lines = db.prepare(
    "SELECT id, number, name, color FROM lines ORDER BY id"
  ).all() as LineRow[];
  const routes = db.prepare(
    "SELECT id, line_id, direction FROM routes ORDER BY line_id, id"
  ).all() as RouteRow[];
  const routeStops = db.prepare(`
    SELECT route_id, stop_id FROM route_stops ORDER BY route_id, position
  `).all() as RouteStopRow[];

  const stopIdsByRoute = new Map<number, number[]>();
  for (const row of routeStops) {
    const stopIds = stopIdsByRoute.get(row.route_id) ?? [];
    stopIds.push(row.stop_id);
    stopIdsByRoute.set(row.route_id, stopIds);
  }

  const routesByLine = new Map<number, MapRoute[]>();
  for (const route of routes) {
    const lineRoutes = routesByLine.get(route.line_id) ?? [];
    lineRoutes.push({
      id: route.id,
      direction: route.direction,
      stop_ids: stopIdsByRoute.get(route.id) ?? [],
    });
    routesByLine.set(route.line_id, lineRoutes);
  }

  return {
    stops,
    stops_without_coordinates,
    lines: lines.map((line) => ({
      ...line,
      routes: routesByLine.get(line.id) ?? [],
    })),
  };
}

