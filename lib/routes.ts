import { db } from "@/lib/db";
import type { StopSummary } from "@/lib/timetables";
import {
  isPlainObject,
  isPositiveInt,
  ValidationError,
  type FieldError,
} from "@/lib/validation";

// Trasy linek (routes) a jejich zastávky (route_stops) -- čtení a správa.
//
// Trasa = jeden směr linky s pořadím zastávek. Spoje (trips) jezdí po
// trasách a jejich jízdní řády odkazují na konkrétní route_stops.

export type Direction = "outbound" | "inbound";

export type Route = {
  id: number;
  line_id: number;
  direction: Direction;
  stops: { stop_order: number; stop: StopSummary }[];
};

export type RouteInput = {
  line_id: number;
  direction: Direction;
  stop_ids: number[];
};

export function getRoute(id: number): Route | null {
  const route = db
    .prepare("SELECT id, line_id, direction FROM routes WHERE id = ?")
    .get(id) as Omit<Route, "stops"> | undefined;
  if (!route) return null;

  const stops = db
    .prepare(
      `SELECT rs.position AS stop_order, s.id AS id, s.name AS name, s.image_url AS image_url
       FROM route_stops rs
       JOIN stops s ON s.id = rs.stop_id
       WHERE rs.route_id = ?
       ORDER BY rs.position`
    )
    .all(id) as (StopSummary & { stop_order: number })[];

  return {
    ...route,
    stops: stops.map(({ stop_order, ...stop }) => ({ stop_order, stop })),
  };
}

export function getRoutesOfLine(lineId: number): Route[] {
  const ids = db
    .prepare("SELECT id FROM routes WHERE line_id = ? ORDER BY id")
    .all(lineId) as { id: number }[];
  return ids.map(({ id }) => getRoute(id)!);
}

const ROUTE_KEYS = new Set(["line_id", "direction", "stop_ids"]);

// Ověří tvar vstupu i to, že linka a zastávky existují.
export function validateRouteInput(body: unknown): RouteInput {
  const errors: FieldError[] = [];

  if (!isPlainObject(body)) {
    throw new ValidationError([{ field: "body", message: "Expected a JSON object" }]);
  }

  for (const key of Object.keys(body)) {
    if (!ROUTE_KEYS.has(key)) errors.push({ field: key, message: "Unknown field" });
  }

  const { line_id, direction, stop_ids } = body;

  if (!isPositiveInt(line_id)) {
    errors.push({ field: "line_id", message: "Must be a positive integer" });
  } else if (!db.prepare("SELECT 1 FROM lines WHERE id = ?").get(line_id)) {
    errors.push({ field: "line_id", message: "Line does not exist" });
  }

  if (direction !== "outbound" && direction !== "inbound") {
    errors.push({ field: "direction", message: "Must be outbound or inbound" });
  }

  if (!Array.isArray(stop_ids) || stop_ids.length < 2) {
    errors.push({ field: "stop_ids", message: "Must be an array of at least 2 stop IDs" });
  } else if (!stop_ids.every(isPositiveInt)) {
    errors.push({ field: "stop_ids", message: "Every stop ID must be a positive integer" });
  } else if (new Set(stop_ids).size !== stop_ids.length) {
    const duplicate = stop_ids.find((id, index) => stop_ids.indexOf(id) !== index);
    errors.push({ field: "stop_ids", message: `Stop ${duplicate} appears on the route more than once` });
  } else {
    const exists = db.prepare("SELECT 1 FROM stops WHERE id = ?");
    for (const stopId of stop_ids) {
      if (!exists.get(stopId)) {
        errors.push({ field: "stop_ids", message: `Stop ${stopId} does not exist` });
      }
    }
  }

  if (errors.length > 0) throw new ValidationError(errors);
  return { line_id, direction, stop_ids } as RouteInput;
}

export function createRoute(input: RouteInput): Route {
  const create = db.transaction(() => {
    const result = db
      .prepare("INSERT INTO routes (line_id, direction) VALUES (?, ?)")
      .run(input.line_id, input.direction);
    const routeId = Number(result.lastInsertRowid);

    const insertStop = db.prepare(
      "INSERT INTO route_stops (route_id, stop_id, position) VALUES (?, ?, ?)"
    );
    input.stop_ids.forEach((stopId, index) => insertStop.run(routeId, stopId, index + 1));
    return routeId;
  });

  return getRoute(create.immediate())!;
}

// Úprava trasy. Zastávky, které na trase zůstávají, si ponechají svůj
// záznam v route_stops (jen se jim změní pořadí), takže jízdní řády
// spojů na nich zůstanou. Odebrané zastávky zmizí i z jízdních řádů.
export function updateRoute(id: number, input: RouteInput): Route | null {
  const update = db.transaction(() => {
    const result = db
      .prepare("UPDATE routes SET line_id = ?, direction = ? WHERE id = ?")
      .run(input.line_id, input.direction, id);
    if (result.changes === 0) return false;

    const current = db
      .prepare("SELECT id, stop_id FROM route_stops WHERE route_id = ?")
      .all(id) as { id: number; stop_id: number }[];
    const wanted = new Set(input.stop_ids);

    const remove = db.prepare("DELETE FROM route_stops WHERE id = ?");
    for (const row of current) if (!wanted.has(row.stop_id)) remove.run(row.id);

    // Pořadí je unikátní v rámci trasy -- nejdřív ho dočasně posuneme
    // mimo rozsah, ať se nové pořadí při přeskládání nesrazí se starým.
    db.prepare("UPDATE route_stops SET position = position + 100000 WHERE route_id = ?").run(id);

    const kept = new Map(current.map((row) => [row.stop_id, row.id]));
    const setPosition = db.prepare("UPDATE route_stops SET position = ? WHERE id = ?");
    const insertStop = db.prepare(
      "INSERT INTO route_stops (route_id, stop_id, position) VALUES (?, ?, ?)"
    );
    input.stop_ids.forEach((stopId, index) => {
      const existing = kept.get(stopId);
      if (existing !== undefined) setPosition.run(index + 1, existing);
      else insertStop.run(id, stopId, index + 1);
    });
    return true;
  });

  return update.immediate() ? getRoute(id) : null;
}

export function deleteRoute(id: number): boolean {
  return db.prepare("DELETE FROM routes WHERE id = ?").run(id).changes > 0;
}

export function routeExists(id: number): boolean {
  return Boolean(db.prepare("SELECT 1 FROM routes WHERE id = ?").get(id));
}

// Trasa, po které už jezdí spoje, nesmí změnit zastávky ani jejich
// pořadí (jízdní řády spojů by přestaly sedět) a nejde ani smazat.
export function routeHasTrips(id: number): boolean {
  return Boolean(db.prepare("SELECT 1 FROM trips WHERE route_id = ? LIMIT 1").get(id));
}

export function routeStopIds(id: number): number[] {
  return (
    db
      .prepare("SELECT stop_id FROM route_stops WHERE route_id = ? ORDER BY position")
      .all(id) as { stop_id: number }[]
  ).map((row) => row.stop_id);
}
