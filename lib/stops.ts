import { db } from "@/lib/db";
import type { Line } from "@/lib/lines";
import { isPlainObject, ValidationError, type FieldError } from "@/lib/validation";

// Zastávky -- čtení a správa (fáze 2, rozšířeno ve fázi 5 podle
// docs phase-5-stops.openapi.yaml).
//
// Poloha na mapě je ve sloupcích map_x/map_y (mohou být null, viz
// migrace 4). is_transfer se neukládá ručně, ale počítá se z tras:
// zastávka je přestupní, když přes ni jezdí trasy aspoň dvou linek.

export type Stop = {
  id: number;
  name: string;
  image_url: string | null;
  wheelchair_accessible: boolean;
  has_shelter: boolean;
  has_ticket_machine: boolean;
  x: number | null;
  y: number | null;
  has_bench: boolean;
  has_display: boolean;
  is_transfer: boolean;
};

// Podoba zastávky v API je od fáze 5 stejná jako v databázi.
export type ApiStop = Stop;

type StopRow = {
  id: number;
  name: string;
  image_url: string | null;
  wheelchair_accessible: number;
  has_shelter: number;
  has_ticket_machine: number;
  map_x: number | null;
  map_y: number | null;
  has_bench: number;
  has_display: number;
  line_count: number;
};

const STOP_SELECT = `
  SELECT s.id, s.name, s.image_url, s.wheelchair_accessible, s.has_shelter,
         s.has_ticket_machine, s.map_x, s.map_y, s.has_bench, s.has_display,
         (SELECT COUNT(DISTINCT r.line_id)
            FROM route_stops rs JOIN routes r ON r.id = rs.route_id
            JOIN lines l ON l.id = r.line_id
           WHERE rs.stop_id = s.id AND l.number <> 'X') AS line_count
  FROM stops s
`;

function mapRow(row: StopRow): Stop {
  return {
    id: row.id,
    name: row.name,
    image_url: row.image_url,
    wheelchair_accessible: Boolean(row.wheelchair_accessible),
    has_shelter: Boolean(row.has_shelter),
    has_ticket_machine: Boolean(row.has_ticket_machine),
    x: row.map_x,
    y: row.map_y,
    has_bench: Boolean(row.has_bench),
    has_display: Boolean(row.has_display),
    is_transfer: row.line_count >= 2,
  };
}

export function getAllStops(): Stop[] {
  const rows = db.prepare(`${STOP_SELECT} ORDER BY s.name`).all() as StopRow[];
  return rows.map(mapRow);
}

export function getStopById(id: number): Stop | null {
  const row = db.prepare(`${STOP_SELECT} WHERE s.id = ?`).get(id) as StopRow | undefined;
  return row ? mapRow(row) : null;
}

export function toApiStop(stop: Stop): ApiStop {
  return stop;
}

export type StopInput = {
  name: string;
  image_url: string | null;
  wheelchair_accessible: boolean;
  has_shelter: boolean;
  has_ticket_machine: boolean;
  x: number | null;
  y: number | null;
  has_bench: boolean;
  has_display: boolean;
};

function toParams(input: StopInput) {
  return {
    name: input.name,
    image_url: input.image_url,
    wheelchair_accessible: input.wheelchair_accessible ? 1 : 0,
    has_shelter: input.has_shelter ? 1 : 0,
    has_ticket_machine: input.has_ticket_machine ? 1 : 0,
    map_x: input.x,
    map_y: input.y,
    has_bench: input.has_bench ? 1 : 0,
    has_display: input.has_display ? 1 : 0,
  };
}

export function createStop(input: StopInput): Stop {
  // Staré sloupce x/y a is_transfer jsou NOT NULL -- vyplníme je
  // výchozí hodnotou, skutečná data jsou v map_x/map_y a v trasách.
  const result = db
    .prepare(
      `INSERT INTO stops (
        name, image_url, is_transfer, x, y, map_x, map_y,
        wheelchair_accessible, has_shelter, has_bench,
        has_ticket_machine, has_display
      ) VALUES (
        @name, @image_url, 0, COALESCE(@map_x, 0), COALESCE(@map_y, 0), @map_x, @map_y,
        @wheelchair_accessible, @has_shelter, @has_bench,
        @has_ticket_machine, @has_display
      )`
    )
    .run(toParams(input));

  return getStopById(Number(result.lastInsertRowid))!;
}

// Mění jen údaje zastávky, ne její id -- zastávka proto zůstává na
// všech trasách a v jízdních řádech, kde byla.
export function updateStop(id: number, input: StopInput): Stop | null {
  const result = db
    .prepare(
      `UPDATE stops SET
        name = @name,
        image_url = @image_url,
        wheelchair_accessible = @wheelchair_accessible,
        has_shelter = @has_shelter,
        has_ticket_machine = @has_ticket_machine,
        map_x = @map_x,
        map_y = @map_y,
        x = COALESCE(@map_x, 0),
        y = COALESCE(@map_y, 0),
        has_bench = @has_bench,
        has_display = @has_display
      WHERE id = @id`
    )
    .run({ id, ...toParams(input) });

  return result.changes > 0 ? getStopById(id) : null;
}

export function deleteStop(id: number): boolean {
  const result = db.prepare("DELETE FROM stops WHERE id = ?").run(id);
  return result.changes > 0;
}

// Linky, na jejichž trasách zastávka leží. Takovou zastávku nejde
// smazat -- rozbila by trasy i jízdní řády (API vrátí 409 Conflict).
export function getLinesUsingStop(id: number): Line[] {
  return db
    .prepare(
      `SELECT DISTINCT l.id AS id, l.number AS number, l.name AS name,
              l.type AS type, l.color AS color
       FROM route_stops rs
       JOIN routes r ON r.id = rs.route_id
       JOIN lines l ON l.id = r.line_id
       WHERE rs.stop_id = ?
       ORDER BY l.number`
    )
    .all(id) as Line[];
}

// --- Validace vstupu ---

const ALLOWED_STOP_INPUT_KEYS = new Set([
  "name",
  "image_url",
  "wheelchair_accessible",
  "has_shelter",
  "has_ticket_machine",
  "x",
  "y",
  "has_bench",
  "has_display",
]);

// Platná je absolutní http(s) URL, nebo cesta na našem webu začínající
// lomítkem -- tak jsou uložené obrázky výchozích zastávek ze seedu
// ("/images/stops/..."), a správce je musí jít uložit beze změny.
function isValidUrl(value: string): boolean {
  if (/^\/(?!\/)\S*$/.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

// Ověří vstup zastávky a vrátí všechny chyby po polích. Při chybě
// vyhodí ValidationError -- API pak vrátí 422 a nic neuloží.
// Nepovinná pole mají výchozí hodnoty podle Swaggeru (x/y null,
// has_bench/has_display false); PUT posílá vždy celou zastávku.
export function validateStopFields(body: unknown): StopInput {
  if (!isPlainObject(body)) {
    throw new ValidationError([{ field: "body", message: "Expected a JSON object" }]);
  }

  const errors: FieldError[] = [];
  for (const key of Object.keys(body)) {
    if (!ALLOWED_STOP_INPUT_KEYS.has(key)) {
      errors.push({ field: key, message: "Unknown field" });
    }
  }

  const { name, image_url, x, y } = body;

  if (typeof name !== "string") {
    errors.push({ field: "name", message: "Name is required and must be a string" });
  } else if (name.trim().length < 1) {
    errors.push({ field: "name", message: "Name must not be empty" });
  } else if (name.length > 255) {
    errors.push({ field: "name", message: "Name must be at most 255 characters long" });
  }

  if (image_url !== undefined && image_url !== null) {
    if (typeof image_url !== "string") {
      errors.push({ field: "image_url", message: "Image URL must be a string or null" });
    } else if (image_url.length > 255) {
      errors.push({ field: "image_url", message: "Image URL must be at most 255 characters long" });
    } else if (!isValidUrl(image_url)) {
      errors.push({ field: "image_url", message: "Must be a valid URL" });
    }
  }

  for (const field of ["wheelchair_accessible", "has_shelter", "has_ticket_machine"] as const) {
    if (typeof body[field] !== "boolean") {
      errors.push({ field, message: "Required, must be true or false" });
    }
  }
  for (const field of ["has_bench", "has_display"] as const) {
    if (body[field] !== undefined && typeof body[field] !== "boolean") {
      errors.push({ field, message: "Must be true or false" });
    }
  }

  for (const [field, value] of [["x", x], ["y", y]] as const) {
    if (value !== undefined && value !== null && (typeof value !== "number" || !Number.isFinite(value))) {
      errors.push({ field, message: "Must be a number or null" });
    }
  }

  if (errors.length > 0) throw new ValidationError(errors);

  return {
    name: name as string,
    image_url: (image_url as string | null | undefined) ?? null,
    wheelchair_accessible: body.wheelchair_accessible as boolean,
    has_shelter: body.has_shelter as boolean,
    has_ticket_machine: body.has_ticket_machine as boolean,
    x: (x as number | null | undefined) ?? null,
    y: (y as number | null | undefined) ?? null,
    has_bench: (body.has_bench as boolean | undefined) ?? false,
    has_display: (body.has_display as boolean | undefined) ?? false,
  };
}

// Vrátí platné celé číslo >= 1, nebo null (0, záporná čísla,
// desetinná čísla a jiné než číselné hodnoty jsou neplatné).
export function parseStopId(idParam: string): number | null {
  if (!/^[0-9]+$/.test(idParam)) return null;
  const id = Number(idParam);
  if (!Number.isInteger(id) || id < 1) return null;
  return id;
}
