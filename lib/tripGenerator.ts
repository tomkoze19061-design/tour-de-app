import { db } from "@/lib/db";
import { createTripsAtomically, validateTripInput, type PreparedTrip } from "@/lib/trips";
import { isPlainObject, ValidationError, type FieldError } from "@/lib/validation";

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MINUTES_PER_DAY = 1440;

type RouteStopRow = {
  route_stop_id: number;
  stop_id: number;
  name: string;
  image_url: string | null;
  position: number;
};

type GenerateInput = {
  first_departure: string;
  last_departure: string;
  interval_minutes: number;
  travel_minutes: number[];
  dwell_minutes: number;
};

type GeneratedStop = {
  stop_order: number;
  stop: { id: number; name: string; image_url: string | null };
  arrival_time: string;
  arrival_day_offset: number;
  departure_time: string;
  departure_day_offset: number;
};

export type GeneratedTrip = {
  id: number | null;
  route_id: number;
  departure_time: string;
  stops: GeneratedStop[];
};

export type SkippedTrip = { departure_time: string; existing_trip_id: number };
export type GenerateResult = {
  dry_run: boolean;
  trips: GeneratedTrip[];
  skipped: SkippedTrip[];
};

function parseTime(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = TIME.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function formatTime(minutes: number) {
  const inDay = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `${String(Math.floor(inDay / 60)).padStart(2, "0")}:${String(inDay % 60).padStart(2, "0")}`;
}

function validateGenerateInput(body: unknown, stopCount: number): GenerateInput {
  if (!isPlainObject(body)) {
    throw new ValidationError([{ field: "body", message: "Expected a JSON object" }]);
  }
  const errors: FieldError[] = [];
  const allowed = new Set([
    "first_departure",
    "last_departure",
    "interval_minutes",
    "travel_minutes",
    "dwell_minutes",
  ]);
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) errors.push({ field: key, message: "Unknown field" });
  }

  const first = parseTime(body.first_departure);
  const last = parseTime(body.last_departure);
  if (first === null) errors.push({ field: "first_departure", message: "Must be a valid time in HH:MM format" });
  if (last === null) errors.push({ field: "last_departure", message: "Must be a valid time in HH:MM format" });

  const interval = body.interval_minutes;
  if (typeof interval !== "number" || !Number.isInteger(interval) || interval < 1 || interval > 1440) {
    errors.push({ field: "interval_minutes", message: "Must be an integer from 1 to 1440" });
  }

  const travel = body.travel_minutes;
  if (!Array.isArray(travel)) {
    errors.push({ field: "travel_minutes", message: "Must be an array of travel times" });
  } else {
    if (travel.length !== Math.max(0, stopCount - 1)) {
      errors.push({ field: "travel_minutes", message: `Route has ${stopCount} stops, expected ${Math.max(0, stopCount - 1)} travel times` });
    }
    travel.forEach((value, index) => {
      if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
        errors.push({ field: `travel_minutes[${index}]`, message: "Must be a positive integer" });
      }
    });
  }

  const dwell = body.dwell_minutes;
  if (typeof dwell !== "number" || !Number.isInteger(dwell) || dwell < 0) {
    errors.push({ field: "dwell_minutes", message: "Must be a non-negative integer" });
  }
  if (errors.length > 0) throw new ValidationError(errors);

  return {
    first_departure: body.first_departure as string,
    last_departure: body.last_departure as string,
    interval_minutes: interval as number,
    travel_minutes: travel as number[],
    dwell_minutes: dwell as number,
  };
}

function createSchedule(routeId: number, routeStops: RouteStopRow[], departure: number, input: GenerateInput) {
  const times: { arrival: number; departure: number }[] = [];
  let current = departure;
  routeStops.forEach((_stop, index) => {
    if (index > 0) current += input.travel_minutes[index - 1];
    const arrival = current;
    if (index > 0 && index < routeStops.length - 1) current += input.dwell_minutes;
    times.push({ arrival, departure: current });
  });

  const stops = routeStops.map((routeStop, index) => {
    const time = times[index];
    return {
      stop_id: routeStop.stop_id,
      arrival_time: formatTime(time.arrival),
      arrival_day_offset: Math.floor(time.arrival / MINUTES_PER_DAY),
      departure_time: formatTime(time.departure),
      departure_day_offset: Math.floor(time.departure / MINUTES_PER_DAY),
    };
  });

  // Reuse the phase 5 validator so generated and manually entered
  // timetables follow exactly the same route and time rules.
  const prepared = validateTripInput({ route_id: routeId, stops }) as PreparedTrip;
  const generatedStops: GeneratedStop[] = routeStops.map((routeStop, index) => {
    const time = times[index];
    return {
      stop_order: routeStop.position,
      stop: { id: routeStop.stop_id, name: routeStop.name, image_url: routeStop.image_url },
      arrival_time: formatTime(time.arrival),
      arrival_day_offset: Math.floor(time.arrival / MINUTES_PER_DAY),
      departure_time: formatTime(time.departure),
      departure_day_offset: Math.floor(time.departure / MINUTES_PER_DAY),
    };
  });
  return { prepared, stops: generatedStops };
}

export function generateTrips(routeId: number, body: unknown, dryRun: boolean): GenerateResult {
  const routeStops = db.prepare(`
    SELECT rs.id AS route_stop_id, s.id AS stop_id, s.name, s.image_url, rs.position
    FROM route_stops rs
    JOIN stops s ON s.id = rs.stop_id
    WHERE rs.route_id = ?
    ORDER BY rs.position
  `).all(routeId) as RouteStopRow[];
  if (routeStops.length < 2) {
    throw new ValidationError([{ field: "route_id", message: "Route must have at least two stops" }]);
  }
  const input = validateGenerateInput(body, routeStops.length);
  const first = parseTime(input.first_departure)!;
  const rawLast = parseTime(input.last_departure)!;
  const last = rawLast < first ? rawLast + MINUTES_PER_DAY : rawLast;
  const departures: number[] = [];
  for (let time = first; time <= last; time += input.interval_minutes) departures.push(time);

  const existingRows = db.prepare(`
    SELECT t.id, st.departure_minutes
    FROM trips t
    JOIN stop_times st ON st.trip_id = t.id AND st.route_id = t.route_id
    JOIN route_stops rs ON rs.id = st.route_stop_id AND rs.route_id = t.route_id
    WHERE t.route_id = ? AND rs.position = 1
  `).all(routeId) as { id: number; departure_minutes: number }[];
  const existingByTime = new Map<number, number>();
  for (const row of existingRows) existingByTime.set(row.departure_minutes % MINUTES_PER_DAY, row.id);

  const newTrips: { departure: number; prepared: PreparedTrip; stops: GeneratedStop[] }[] = [];
  const skipped: SkippedTrip[] = [];
  const errors: FieldError[] = [];
  for (const absoluteDeparture of departures) {
    const departure = absoluteDeparture % MINUTES_PER_DAY;
    try {
      const schedule = createSchedule(routeId, routeStops, departure, input);
      const existingId = existingByTime.get(departure);
      if (existingId !== undefined) {
        skipped.push({ departure_time: formatTime(departure), existing_trip_id: existingId });
      } else {
        newTrips.push({ departure, ...schedule });
      }
    } catch (error) {
      if (error instanceof ValidationError) {
        errors.push(...error.details.map((detail) => ({
          field: `trips[${formatTime(departure)}].${detail.field}`,
          message: detail.message,
        })));
      } else throw error;
    }
  }
  if (errors.length > 0) throw new ValidationError(errors);

  const ids = dryRun ? newTrips.map(() => null) : createTripsAtomically(newTrips.map((trip) => trip.prepared));
  return {
    dry_run: dryRun,
    trips: newTrips.map((trip, index) => ({
      id: ids[index],
      route_id: routeId,
      departure_time: formatTime(trip.departure),
      stops: trip.stops,
    })),
    skipped,
  };
}
