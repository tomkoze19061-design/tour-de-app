import Database from "better-sqlite3";
import path from "node:path";
import { runMigrations } from "@/lib/migrations";
import { seedStops } from "@/lib/seedStops";
import { seedNetwork } from "@/lib/seedNetwork";
import { seedTimetables } from "@/lib/seedTimetables";
import { seedAdmin } from "@/lib/seedAdmin";
import { seedLineX } from "@/lib/seedLineX";

const dbPath = path.join(process.cwd(), "app.db");
export const db = new Database(dbPath);

// Když databázi používá víc procesů naráz (paralelní workery při
// `next build`), počkáme až 10 s na uvolnění zámku, místo abychom
// hned spadli s chybou "database is locked".
db.pragma("busy_timeout = 10000");

// SQLite ve výchozím stavu cizí klíče nevynucuje -- zapneme je,
// aby šlo mít v databázi skutečné vazby mezi tabulkami.
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS team (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS members (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS stops (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL CHECK (length(name) <= 255),
    image_url TEXT CHECK (image_url IS NULL OR length(image_url) <= 255),
    is_transfer INTEGER NOT NULL DEFAULT 0,
    x REAL NOT NULL,
    y REAL NOT NULL,
    wheelchair_accessible INTEGER NOT NULL DEFAULT 0,
    has_shelter INTEGER NOT NULL DEFAULT 0,
    has_bench INTEGER NOT NULL DEFAULT 0,
    has_ticket_machine INTEGER NOT NULL DEFAULT 0,
    has_display INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    number TEXT NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    color TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS routes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    line_id INTEGER NOT NULL REFERENCES lines(id) ON DELETE CASCADE,
    direction TEXT NOT NULL CHECK (direction IN ('outbound', 'inbound'))
  );
`);

// Zastávky na trasách (route_stops), spoje a jízdní řády vytvářejí
// číslované migrace -- viz lib/migrations.ts.
runMigrations(db);

// Databázi naplníme daty jen jednou -- při prvním spuštění,
// kdy jsou tabulky ještě prázdné. Kontrola i vložení běží v jedné
// IMMEDIATE transakci, aby paralelní procesy nevložily tým dvakrát.
const seedTeam = db.transaction(() => {
  const teamCount = (
    db.prepare("SELECT COUNT(*) as count FROM team").get() as {
      count: number;
    }
  ).count;

  if (teamCount > 0) return;

  db.prepare("INSERT INTO team (name) VALUES (?)").run("OBLÁČKOVÝ_MEDVÝDCY");

  const insertMember = db.prepare("INSERT INTO members (name) VALUES (?)");
  for (const name of ["Tomáš Koželuh", "Jakub Vejšický", "Jan Junek"]) {
    insertMember.run(name);
  }
});

seedTeam.immediate();

seedStops(db);
seedNetwork(db);
seedTimetables(db);
seedLineX(db);
seedAdmin(db);

export function getTeamInfo() {
  const team = db.prepare("SELECT name FROM team LIMIT 1").get() as
    | { name: string }
    | undefined;
  const members = db.prepare("SELECT name FROM members").all() as {
    name: string;
  }[];

  return {
    teamName: team?.name ?? "",
    members: members.map((m) => m.name),
  };
}
