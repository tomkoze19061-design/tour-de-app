import { db } from "@/lib/db";
import { toApiTime } from "@/lib/time";

export type Issue = {
  type: "stop_without_route" | "line_without_route" | "route_without_trip" | "interval_gap";
  entity: { kind: "stop" | "line" | "route"; id: number; name: string };
  message: string;
  gap_from?: string;
  gap_to?: string;
};

export function getStatsOverview() {
  const row = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM stops) AS stops,
      (SELECT COUNT(*) FROM lines) AS lines,
      (SELECT COUNT(*) FROM routes) AS routes,
      (SELECT COUNT(*) FROM trips) AS trips
  `).get() as { stops: number; lines: number; routes: number; trips: number };
  return row;
}

export function getLineFrequency(lineId: number) {
  const result = { line_id: lineId, outbound: Array(24).fill(0) as number[], inbound: Array(24).fill(0) as number[] };
  const rows = db.prepare(`
    SELECT r.direction, CAST((st.departure_minutes % 1440) / 60 AS INTEGER) AS hour, COUNT(*) AS count
    FROM routes r
    JOIN trips t ON t.route_id = r.id
    JOIN route_stops rs ON rs.route_id = r.id AND rs.position = 1
    JOIN stop_times st ON st.trip_id = t.id AND st.route_stop_id = rs.id
    WHERE r.line_id = ?
    GROUP BY r.direction, hour
  `).all(lineId) as { direction: "outbound" | "inbound"; hour: number; count: number }[];
  for (const row of rows) result[row.direction][row.hour] = row.count;
  return result;
}

export function getStopRanking(limit: number) {
  return db.prepare(`
    SELECT s.id, s.name, COUNT(st.id) AS departures
    FROM stops s
    LEFT JOIN route_stops rs ON rs.stop_id = s.id
      AND rs.position < (SELECT MAX(last_rs.position) FROM route_stops last_rs WHERE last_rs.route_id = rs.route_id)
    LEFT JOIN stop_times st ON st.route_stop_id = rs.id
    GROUP BY s.id, s.name
    ORDER BY departures DESC, s.name COLLATE NOCASE ASC, s.id ASC
    LIMIT ?
  `).all(limit).map((row) => {
    const item = row as { id: number; name: string; departures: number };
    return { stop: { id: item.id, name: item.name }, departures: item.departures };
  });
}

export function getStatsIssues(maxGap: number): Issue[] {
  const issues: Issue[] = [];
  const stops = db.prepare(`
    SELECT s.id, s.name FROM stops s
    WHERE NOT EXISTS (SELECT 1 FROM route_stops rs WHERE rs.stop_id = s.id)
    ORDER BY s.name COLLATE NOCASE, s.id
  `).all() as { id: number; name: string }[];
  for (const stop of stops) issues.push({
    type: "stop_without_route", entity: { kind: "stop", id: stop.id, name: stop.name },
    message: `Zastávkou ${stop.name} nevede žádná trasa.`,
  });

  const lines = db.prepare(`
    SELECT l.id, l.number FROM lines l
    WHERE NOT EXISTS (SELECT 1 FROM routes r WHERE r.line_id = l.id)
    ORDER BY l.number COLLATE NOCASE, l.id
  `).all() as { id: number; number: string }[];
  for (const line of lines) issues.push({
    type: "line_without_route", entity: { kind: "line", id: line.id, name: line.number },
    message: `Linka ${line.number} nemá žádnou trasu.`,
  });

  const routes = db.prepare(`
    SELECT r.id, r.direction, l.number FROM routes r
    JOIN lines l ON l.id = r.line_id ORDER BY l.number, r.id
  `).all() as { id: number; direction: "outbound" | "inbound"; number: string }[];
  const departures = db.prepare(`
    SELECT st.departure_minutes FROM trips t
    JOIN stop_times st ON st.trip_id = t.id AND st.route_id = t.route_id
    JOIN route_stops rs ON rs.id = st.route_stop_id AND rs.route_id = t.route_id AND rs.position = 1
    WHERE t.route_id = ? ORDER BY st.departure_minutes, t.id
  `);
  for (const route of routes) {
    const routeName = `${route.number} ${route.direction}`;
    const times = departures.all(route.id) as { departure_minutes: number }[];
    if (times.length === 0) {
      issues.push({
        type: "route_without_trip", entity: { kind: "route", id: route.id, name: routeName },
        message: `Trasa ${routeName} nemá žádné spoje.`,
      });
      continue;
    }
    for (let index = 1; index < times.length; index += 1) {
      const from = times[index - 1].departure_minutes;
      const to = times[index].departure_minutes;
      const gap = to - from;
      if (gap > maxGap) {
        const fromTime = toApiTime(from).time;
        const toTime = toApiTime(to).time;
        issues.push({
          type: "interval_gap", entity: { kind: "route", id: route.id, name: routeName },
          message: `Na trase ${routeName} je mezi spoji mezera ${gap} minut (${fromTime}–${toTime}).`,
          gap_from: fromTime, gap_to: toTime,
        });
      }
    }
  }
  return issues;
}
