import { db } from "@/lib/db";
import type { Line } from "@/lib/lines";
import {
  allNotices,
  applyRestrictions,
  unrestricted,
  type AdjustedTrip,
  type NoticeRef,
  type Platform,
  type StopMode,
} from "@/lib/restrictions";
import { toApiTime } from "@/lib/time";

// Datová vrstva pro spoje a jízdní řády.
//
// Základ odpovědí je podle docs/api/phase-4-timetables.openapi.yaml, fáze 6
// přidává datum provozu (service_date) a omezení z lib/restrictions.ts.
// Funkce s date = null vracejí základní jízdní řád bez omezení (správa).
// Pole boarding_type, alighting_type a service_notices zůstávají z fáze 4.

export type Direction = "outbound" | "inbound";

export type BoardingType = "regular" | "request_stop" | "not_available";
export type AlightingType = "regular" | "notify_driver" | "not_available";

export type StopSummary = {
  id: number;
  name: string;
  image_url: string | null;
};

export type TripSummary = {
  id: number;
  // Trasa, po které spoj jede (potřebuje ji správa spojů).
  route_id: number;
  line: Line;
  direction: Direction;
  origin: StopSummary;
  destination: StopSummary;
  departure_time: string;
  departure_day_offset: number;
  wheelchair_accessible: boolean;
  service_notices: never[];
  notices: NoticeRef[];
};

export type TripStopTime = {
  stop_order: number;
  stop: StopSummary;
  arrival_time: string;
  arrival_day_offset: number;
  departure_time: string;
  departure_day_offset: number;
  stop_mode: StopMode;
  platform: Platform;
  boarding_type: BoardingType;
  alighting_type: AlightingType;
  service_notices: never[];
  notices: NoticeRef[];
};

export type TripDetail = TripSummary & { stops: TripStopTime[] };

export type Departure = {
  trip_id: number;
  line: Line;
  direction: Direction;
  destination: StopSummary;
  arrival_time: string;
  arrival_day_offset: number;
  departure_time: string;
  departure_day_offset: number;
  stop_mode: StopMode;
  platform: Platform;
  boarding_type: BoardingType;
  alighting_type: AlightingType;
  wheelchair_accessible: boolean;
  service_notices: never[];
  notices: NoticeRef[];
};

// Jeden řádek jízdního řádu spoje tak, jak ho čteme z databáze.
type TimetableRow = {
  trip_id: number;
  route_id: number;
  trip_wheelchair_accessible: number;
  direction: Direction;
  line_id: number;
  line_number: string;
  line_name: string;
  line_type: string;
  line_color: string;
  position: number;
  stop_id: number;
  stop_name: string;
  stop_image_url: string | null;
  arrival_minutes: number;
  departure_minutes: number;
};

const TIMETABLE_SELECT = `
  SELECT
    t.id AS trip_id,
    t.route_id AS route_id,
    t.wheelchair_accessible AS trip_wheelchair_accessible,
    r.direction AS direction,
    l.id AS line_id, l.number AS line_number, l.name AS line_name,
    l.type AS line_type, l.color AS line_color,
    rs.position AS position,
    s.id AS stop_id, s.name AS stop_name, s.image_url AS stop_image_url,
    st.arrival_minutes AS arrival_minutes,
    st.departure_minutes AS departure_minutes
  FROM trips t
  JOIN routes r ON r.id = t.route_id
  JOIN lines l ON l.id = r.line_id
  JOIN stop_times st ON st.trip_id = t.id
  JOIN route_stops rs ON rs.id = st.route_stop_id
  JOIN stops s ON s.id = rs.stop_id
`;

function toLine(row: TimetableRow): Line {
  return {
    id: row.line_id,
    number: row.line_number,
    name: row.line_name,
    type: row.line_type,
    color: row.line_color,
  };
}

function findStop(name: string): StopSummary | undefined {
  return db.prepare("SELECT id, name, image_url FROM stops WHERE name = ?").get(name) as StopSummary | undefined;
}

// Řádky jednoho spoje -> jeho podoba v daný den (null = nejede).
function adjust(rows: TimetableRow[], date: string | null): AdjustedTrip | null {
  const first = rows[0];
  const base = {
    lineNumber: first.line_number,
    direction: first.direction,
    wheelchairAccessible: Boolean(first.trip_wheelchair_accessible),
    stops: rows.map((row) => ({
      id: row.stop_id,
      name: row.stop_name,
      image_url: row.stop_image_url,
      arrival: row.arrival_minutes,
      departure: row.departure_minutes,
    })),
  };
  return date === null ? unrestricted(base) : applyRestrictions(base, date, findStop);
}

const pickStop = (stop: StopSummary): StopSummary => ({
  id: stop.id,
  name: stop.name,
  image_url: stop.image_url,
});

// Výchozí a cílová zastávka jsou první a poslední zastávka, kterou spoj
// v daný den obsluhuje; čas odjezdu je odjezd z výchozí zastávky.
function toSummary(row: TimetableRow, trip: AdjustedTrip): TripSummary {
  const first = trip.stops[0];
  const last = trip.stops[trip.stops.length - 1];
  const departure = toApiTime(first.departure);
  return {
    id: row.trip_id,
    route_id: row.route_id,
    line: toLine(row),
    direction: row.direction,
    origin: pickStop(first),
    destination: pickStop(last),
    departure_time: departure.time,
    departure_day_offset: departure.dayOffset,
    wheelchair_accessible: trip.wheelchairAccessible,
    service_notices: [],
    notices: allNotices(trip),
  };
}

// Na výchozí zastávce spoje se nevystupuje, na konečné nenastupuje a kde
// spoj projíždí, nelze ani jedno.
function boardingType(index: number, count: number, mode: StopMode): BoardingType {
  if (index === count - 1 || mode === "pass_through") return "not_available";
  return mode === "request_stop" ? "request_stop" : "regular";
}

function alightingType(index: number, mode: StopMode): AlightingType {
  if (index === 0 || mode === "pass_through") return "not_available";
  return mode === "request_stop" ? "notify_driver" : "regular";
}

function groupByTrip(rows: TimetableRow[]): Map<number, TimetableRow[]> {
  const map = new Map<number, TimetableRow[]>();
  for (const row of rows) {
    const list = map.get(row.trip_id) ?? [];
    list.push(row);
    map.set(row.trip_id, list);
  }
  return map;
}

// Spoje linky jedoucí v daný den, chronologicky podle odjezdu z výchozí
// zastávky. Spoj ve 23:52 tak zůstane posledním večerním spojem.
export function getLineTrips(lineId: number, date: string | null): TripSummary[] {
  const rows = db
    .prepare(
      `${TIMETABLE_SELECT}
       WHERE r.line_id = ?
       ORDER BY t.id, rs.position`
    )
    .all(lineId) as TimetableRow[];

  return [...groupByTrip(rows).values()]
    .flatMap((tripRows) => {
      const trip = adjust(tripRows, date);
      return trip ? [{ summary: toSummary(tripRows[0], trip), start: trip.stops[0].departure }] : [];
    })
    .sort((a, b) => a.start - b.start || a.summary.id - b.summary.id)
    .map((t) => t.summary);
}

export function getTripDetail(tripId: number, date: string | null): TripDetail | null {
  const rows = db
    .prepare(
      `${TIMETABLE_SELECT}
       WHERE t.id = ?
       ORDER BY rs.position`
    )
    .all(tripId) as TimetableRow[];

  if (rows.length === 0) return null;
  const trip = adjust(rows, date);
  if (!trip) return null;

  return {
    ...toSummary(rows[0], trip),
    stops: trip.stops.map((stop, index) => {
      const arrival = toApiTime(stop.arrival);
      const departure = toApiTime(stop.departure);
      return {
        stop_order: index + 1,
        stop: pickStop(stop),
        arrival_time: arrival.time,
        arrival_day_offset: arrival.dayOffset,
        departure_time: departure.time,
        departure_day_offset: departure.dayOffset,
        stop_mode: stop.mode,
        platform: stop.platform,
        boarding_type: boardingType(index, trip.stops.length, stop.mode),
        alighting_type: alightingType(index, stop.mode),
        service_notices: [],
        notices: stop.notices,
      };
    }),
  };
}

// Odjezdy ze zastávky napříč všemi linkami, seřazené podle času odjezdu
// (ne příjezdu). Spoje, které na zastávce končí nebo ji jen projíždějí,
// nevracíme. Bereme všechny spoje, protože objížďka může spoj přivést i na
// zastávku, která na jeho běžné trase není.
export function getStopDepartures(stopId: number, date: string): Departure[] {
  const rows = db
    .prepare(`${TIMETABLE_SELECT} ORDER BY t.id, rs.position`)
    .all() as TimetableRow[];

  const departures: { departure: Departure; sortKey: number; arrival: number }[] = [];

  for (const tripRows of groupByTrip(rows).values()) {
    const trip = adjust(tripRows, date);
    if (!trip) continue;
    const index = trip.stops.findIndex((s) => s.id === stopId);
    if (index === -1 || index === trip.stops.length - 1) continue;

    const here = trip.stops[index];
    if (here.mode === "pass_through") continue;

    const row = tripRows[0];
    const arrival = toApiTime(here.arrival);
    const departure = toApiTime(here.departure);

    departures.push({
      departure: {
        trip_id: row.trip_id,
        line: toLine(row),
        direction: row.direction,
        destination: pickStop(trip.stops[trip.stops.length - 1]),
        arrival_time: arrival.time,
        arrival_day_offset: arrival.dayOffset,
        departure_time: departure.time,
        departure_day_offset: departure.dayOffset,
        stop_mode: here.mode,
        platform: here.platform,
        boarding_type: boardingType(index, trip.stops.length, here.mode),
        alighting_type: alightingType(index, here.mode),
        wheelchair_accessible: trip.wheelchairAccessible,
        service_notices: [],
        notices: [...trip.notices, ...here.notices],
      },
      sortKey: here.departure,
      arrival: here.arrival,
    });
  }

  return departures
    .sort(
      (a, b) =>
        a.sortKey - b.sortKey ||
        a.arrival - b.arrival ||
        a.departure.trip_id - b.departure.trip_id
    )
    .map((d) => d.departure);
}
