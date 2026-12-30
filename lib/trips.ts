import { db } from "@/lib/db";
import {
  isPlainObject,
  isPositiveInt,
  ValidationError,
  type FieldError,
} from "@/lib/validation";

// Správa spojů (trips) a jejich jízdních řádů (stop_times).
//
// Vstup: { route_id, stops: [{ stop_id, arrival_time, arrival_day_offset,
// departure_time, departure_day_offset }] }. Časy jsou HH:MM a day_offset
// říká, kolikátý den od výjezdu spoje to je (0 = týž den, 1 = po půlnoci).
// V databázi je ukládáme jako minuty provozního dne (viz migrace 2).

export type StopTimeInput = {
  stop_id: number;
  arrival_time: string;
  arrival_day_offset: number;
  departure_time: string;
  departure_day_offset: number;
};

export type TripInput = { route_id: number; stops: StopTimeInput[] };

// Ověřený vstup převedený na záznamy route_stops a minuty.
export type PreparedTrip = {
  route_id: number;
  rows: { route_stop_id: number; arrival: number; departure: number }[];
};

const TRIP_KEYS = new Set(["route_id", "stops"]);
const STOP_KEYS = new Set([
  "stop_id",
  "arrival_time",
  "arrival_day_offset",
  "departure_time",
  "departure_day_offset",
]);
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

function toMinutes(time: unknown, offset: unknown): number | null {
  if (typeof time !== "string") return null;
  const match = TIME.exec(time);
  if (!match) return null;
  if (typeof offset !== "number" || !Number.isInteger(offset) || offset < 0 || offset > 1) {
    return null;
  }
  return offset * 1440 + Number(match[1]) * 60 + Number(match[2]);
}

export function validateTripInput(body: unknown): PreparedTrip {
  if (!isPlainObject(body)) {
    throw new ValidationError([{ field: "body", message: "Expected a JSON object" }]);
  }

  const errors: FieldError[] = [];
  for (const key of Object.keys(body)) {
    if (!TRIP_KEYS.has(key)) errors.push({ field: key, message: "Unknown field" });
  }

  const { route_id, stops } = body;

  // Zastávky trasy: stop_id -> { id záznamu route_stops, pořadí }.
  let routeStops: Map<number, { id: number; position: number }> | null = null;
  if (!isPositiveInt(route_id)) {
    errors.push({ field: "route_id", message: "Must be a positive integer" });
  } else if (!db.prepare("SELECT 1 FROM routes WHERE id = ?").get(route_id)) {
    errors.push({ field: "route_id", message: "Route does not exist" });
  } else {
    const rows = db
      .prepare("SELECT id, stop_id, position FROM route_stops WHERE route_id = ?")
      .all(route_id) as { id: number; stop_id: number; position: number }[];
    routeStops = new Map(rows.map((r) => [r.stop_id, { id: r.id, position: r.position }]));
  }

  const prepared: { route_stop_id: number; position: number; arrival: number; departure: number }[] = [];

  if (!Array.isArray(stops) || stops.length < 2) {
    errors.push({ field: "stops", message: "Must be an array of at least 2 stop times" });
  } else {
    const seen = new Set<number>();
    stops.forEach((item, index) => {
      const field = `stops[${index}]`;
      if (!isPlainObject(item)) {
        errors.push({ field, message: "Expected an object" });
        return;
      }
      for (const key of Object.keys(item)) {
        if (!STOP_KEYS.has(key)) errors.push({ field: `${field}.${key}`, message: "Unknown field" });
      }

      const arrival = toMinutes(item.arrival_time, item.arrival_day_offset);
      const departure = toMinutes(item.departure_time, item.departure_day_offset);
      if (arrival === null) {
        errors.push({ field: `${field}.arrival_time`, message: "Invalid time (HH:MM) or day offset (0 or 1)" });
      }
      if (departure === null) {
        errors.push({ field: `${field}.departure_time`, message: "Invalid time (HH:MM) or day offset (0 or 1)" });
      }
      if (arrival !== null && departure !== null && arrival > departure) {
        errors.push({ field: `${field}.departure_time`, message: "Departure must not be earlier than arrival" });
      }

      if (!isPositiveInt(item.stop_id)) {
        errors.push({ field: `${field}.stop_id`, message: "Must be a positive integer" });
        return;
      }
      if (seen.has(item.stop_id)) {
        errors.push({ field: `${field}.stop_id`, message: "A stop can appear in a timetable only once" });
        return;
      }
      seen.add(item.stop_id);

      if (routeStops) {
        const routeStop = routeStops.get(item.stop_id);
        if (!routeStop) {
          errors.push({ field: `${field}.stop_id`, message: "Stop is not on the route" });
        } else if (arrival !== null && departure !== null) {
          prepared.push({ route_stop_id: routeStop.id, position: routeStop.position, arrival, departure });
        }
      }
    });
  }

  // Jízdní řád musí obsahovat každou zastávku trasy právě jednou a ve
  // stejném pořadí jako trasa -- pořadí se nikdy tiše nepřehazuje.
  if (routeStops && Array.isArray(stops) && errors.length === 0) {
    const missing = [...routeStops.keys()].filter((stopId) => !seenStop(stops, stopId));
    if (missing.length > 0) {
      errors.push({
        field: "stops",
        message: `The timetable must contain every stop of the route; missing stops: ${missing.join(", ")}`,
      });
    }
    for (let i = 1; i < prepared.length; i++) {
      if (prepared[i].position < prepared[i - 1].position) {
        errors.push({ field: `stops[${i}].stop_id`, message: "Stops must follow the order of the route" });
        break;
      }
    }
  }

  // Časy musí jít v pořadí trasy po sobě (day_offset řeší přechod přes
  // půlnoc) -- spoj nemůže přijet dřív, než odjel z předchozí zastávky.
  for (let i = 1; i < prepared.length; i++) {
    if (prepared[i].arrival < prepared[i - 1].departure) {
      errors.push({
        field: `stops[${i}].arrival_time`,
        message: "Arrival must not be earlier than departure from the previous stop",
      });
      break;
    }
  }

  if (errors.length > 0) throw new ValidationError(errors);

  return {
    route_id: route_id as number,
    rows: prepared.map(({ route_stop_id, arrival, departure }) => ({ route_stop_id, arrival, departure })),
  };
}

function seenStop(stops: unknown[], stopId: number): boolean {
  return stops.some((item) => isPlainObject(item) && item.stop_id === stopId);
}

export function tripExists(id: number): boolean {
  return Boolean(db.prepare("SELECT 1 FROM trips WHERE id = ?").get(id));
}

function insertStopTimes(tripId: number, trip: PreparedTrip) {
  const insert = db.prepare(
    `INSERT INTO stop_times (trip_id, route_id, route_stop_id, arrival_minutes, departure_minutes)
     VALUES (?, ?, ?, ?, ?)`
  );
  for (const row of trip.rows) {
    insert.run(tripId, trip.route_id, row.route_stop_id, row.arrival, row.departure);
  }
}

export function createTrip(trip: PreparedTrip): number {
  const create = db.transaction(() => {
    const result = db.prepare("INSERT INTO trips (route_id) VALUES (?)").run(trip.route_id);
    const tripId = Number(result.lastInsertRowid);
    insertStopTimes(tripId, trip);
    return tripId;
  });
  return create.immediate();
}

// Nahradí trasu i celý jízdní řád spoje. Vrátí false, pokud spoj neexistuje.
export function updateTrip(id: number, trip: PreparedTrip): boolean {
  const update = db.transaction(() => {
    if (!db.prepare("SELECT 1 FROM trips WHERE id = ?").get(id)) return false;
    // Jízdní řád odkazuje na (trip_id, route_id) -- nejdřív ho smažeme,
    // pak můžeme spoji změnit trasu a vložit nové časy.
    db.prepare("DELETE FROM stop_times WHERE trip_id = ?").run(id);
    db.prepare("UPDATE trips SET route_id = ? WHERE id = ?").run(trip.route_id, id);
    insertStopTimes(id, trip);
    return true;
  });
  return update.immediate();
}

export function deleteTrip(id: number): boolean {
  return db.prepare("DELETE FROM trips WHERE id = ?").run(id).changes > 0;
}

// Uloží celou dávku v jedné transakci: chyba kteréhokoli spoje vrátí
// databázi do stavu před generováním.
export function createTripsAtomically(trips: PreparedTrip[]): number[] {
  const create = db.transaction(() => trips.map((trip) => {
    const result = db.prepare("INSERT INTO trips (route_id) VALUES (?)").run(trip.route_id);
    const tripId = Number(result.lastInsertRowid);
    insertStopTimes(tripId, trip);
    return tripId;
  }));
  return create.immediate();
}
