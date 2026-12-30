import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { parseSourceTime } from "@/lib/time";

// Dočasná noční linka X (public/data/temporary_x_service.json).
// Linka je v databázi vždy; kdy její spoje jezdí, určuje lib/restrictions.ts.
// Běží i nad už naplněnou databází a podruhé nic nezmění.

type SourceTrip = { id: number; source_trip_id: string; service_ref: string; block_ref: string; direction_id: 0 | 1 };
type SourceStopTime = { trip_id: number; stop_sequence: number; stop_name: string; arrival_time: string; departure_time: string };

export function seedLineX(db: Database.Database) {
  const file = path.join(process.cwd(), "public", "data", "temporary_x_service.json");
  const data = JSON.parse(fs.readFileSync(file, "utf-8")) as { trips: SourceTrip[]; stop_times: SourceStopTime[] };

  const seed = db.transaction(() => {
    if (db.prepare("SELECT 1 FROM lines WHERE number = 'X'").get()) return;

    const lineId = db
      .prepare("INSERT INTO lines (number, name, type, color) VALUES ('X', 'Náhradní noční linka', 'bus', '#1A1A1A')")
      .run().lastInsertRowid;

    for (const trip of data.trips) {
      const times = data.stop_times
        .filter((t) => t.trip_id === trip.id)
        .sort((a, b) => a.stop_sequence - b.stop_sequence);
      const routeId = db
        .prepare("INSERT INTO routes (line_id, direction) VALUES (?, ?)")
        .run(lineId, trip.direction_id === 0 ? "outbound" : "inbound").lastInsertRowid;

      // Bezbariérovost zdroj neuvádí, proto ji neslibujeme (0).
      db.prepare(
        `INSERT INTO trips (id, route_id, source_trip_id, service_ref, block_ref, wheelchair_accessible)
         VALUES (?, ?, ?, ?, ?, 0)`
      ).run(trip.id, routeId, trip.source_trip_id, trip.service_ref, trip.block_ref);

      for (const time of times) {
        const stop = db.prepare("SELECT id FROM stops WHERE name = ?").get(time.stop_name) as { id: number } | undefined;
        if (!stop) continue; // zastávku mezitím někdo přejmenoval nebo smazal
        const routeStopId = db
          .prepare("INSERT INTO route_stops (route_id, stop_id, position) VALUES (?, ?, ?)")
          .run(routeId, stop.id, time.stop_sequence).lastInsertRowid;
        db.prepare(
          `INSERT INTO stop_times (trip_id, route_id, route_stop_id, arrival_minutes, departure_minutes)
           VALUES (?, ?, ?, ?, ?)`
        ).run(trip.id, routeId, routeStopId, parseSourceTime(time.arrival_time), parseSourceTime(time.departure_time));
      }
    }
  });

  seed.immediate();
}
