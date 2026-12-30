"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import TripGenerator from "@/components/admin/TripGenerator";
import {
  Alert,
  apiCall,
  Button,
  DeleteButton,
  LoadingRow,
  PageHeader,
  Panel,
  SelectField,
  type FieldErrors,
} from "@/components/admin/ui";

type Direction = "outbound" | "inbound";
type Line = { id: number; number: string; name: string; color: string };
type Route = {
  id: number;
  direction: Direction;
  stops: { stop_order: number; stop: { id: number; name: string } }[];
};
type LineDetail = Line & { routes: Route[] };
type TripSummary = {
  id: number;
  route_id: number;
  departure_time: string;
  departure_day_offset: number;
  origin: { name: string };
  destination: { name: string };
};
type TripDetail = TripSummary & {
  stops: {
    stop: { id: number; name: string };
    arrival_time: string;
    arrival_day_offset: number;
    departure_time: string;
    departure_day_offset: number;
  }[];
};

// Jeden řádek editoru jízdního řádu = jedna zastávka trasy.
type Row = {
  stop_id: number;
  name: string;
  arrival_time: string;
  arrival_next_day: boolean;
  departure_time: string;
  departure_next_day: boolean;
};

const DIRECTION_LABEL: Record<Direction, string> = { outbound: "tam", inbound: "zpět" };

// Prázdný jízdní řád pro trasu: všechny její zastávky v pořadí trasy,
// předvyplněné od 07:00 po 3 minutách.
function rowsForRoute(route: Route): Row[] {
  return route.stops.map((item, index) => {
    const { time, nextDay } = fromMinutes(7 * 60 + index * 3);
    return {
      stop_id: item.stop.id,
      name: item.stop.name,
      arrival_time: time,
      arrival_next_day: nextDay,
      departure_time: time,
      departure_next_day: nextDay,
    };
  });
}

const toMinutes = (time: string, nextDay: boolean) => {
  const [h, m] = time.split(":").map(Number);
  return (nextDay ? 1440 : 0) + h * 60 + m;
};

const fromMinutes = (total: number) => {
  const inDay = ((total % 1440) + 1440) % 1440;
  return {
    time: `${String(Math.floor(inDay / 60)).padStart(2, "0")}:${String(inDay % 60).padStart(2, "0")}`,
    nextDay: total >= 1440,
  };
};

// Kontrola ve formuláři: stejná pravidla jako na serveru (časy vyplněné,
// příjezd ≤ odjezd, po trase chronologicky i přes půlnoc).
function validateRows(rows: Row[]): { errors: FieldErrors; message: string | null } {
  const errors: FieldErrors = {};
  let previousDeparture = -1;
  for (const [index, row] of rows.entries()) {
    if (!/^\d{2}:\d{2}$/.test(row.arrival_time) || !/^\d{2}:\d{2}$/.test(row.departure_time)) {
      errors[`row${index}`] = "Vyplňte příjezd i odjezd.";
      continue;
    }
    const arrival = toMinutes(row.arrival_time, row.arrival_next_day);
    const departure = toMinutes(row.departure_time, row.departure_next_day);
    if (arrival > departure) errors[`row${index}`] = "Příjezd nesmí být později než odjezd.";
    else if (arrival < previousDeparture) {
      errors[`row${index}`] = "Spoj sem nemůže přijet dřív, než odjel z předchozí zastávky. Jede přes půlnoc? Zaškrtněte „+1 den“.";
    }
    previousDeparture = departure;
  }
  const count = Object.keys(errors).length;
  return { errors, message: count ? "Jízdní řád obsahuje chyby – opravte označené řádky." : null };
}

export default function AdminTripsPage() {
  const [lines, setLines] = useState<Line[] | null>(null);
  const [lineId, setLineId] = useState<number | null>(null);
  const [line, setLine] = useState<LineDetail | null>(null);
  const [routeId, setRouteId] = useState<number | null>(null);
  const [trips, setTrips] = useState<TripSummary[] | null>(null);
  const [editing, setEditing] = useState<{ tripId: number | null; rows: Row[] } | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    apiCall<Line[]>("/api/v1/lines").then((result) => {
      if (result.ok) {
        setLines(result.data);
        if (result.data.length > 0) setLineId(result.data[0].id);
      } else setLoadError(result.message);
    });
  }, []);

  const loadLine = useCallback(async (id: number) => {
    const [detail, lineTrips] = await Promise.all([
      apiCall<LineDetail>(`/api/v1/lines/${id}`),
      apiCall<TripSummary[]>(`/api/v1/lines/${id}/trips?view=base`),
    ]);
    if (detail.ok) {
      setLine(detail.data);
      setRouteId((current) =>
        current !== null && detail.data.routes.some((route) => route.id === current)
          ? current
          : detail.data.routes[0]?.id ?? null
      );
    } else setLoadError(detail.message);
    if (lineTrips.ok) setTrips(lineTrips.data);
  }, []);

  useEffect(() => {
    if (lineId === null) return;
    setLine(null);
    setTrips(null);
    setEditing(null);
    loadLine(lineId);
  }, [lineId, loadLine]);

  const route = line?.routes.find((item) => item.id === routeId) ?? null;
  const routeTrips = useMemo(
    () => (trips ?? []).filter((trip) => trip.route_id === routeId),
    [trips, routeId]
  );

  function routeLabel(item: Route) {
    const first = item.stops[0]?.stop.name ?? "?";
    const last = item.stops[item.stops.length - 1]?.stop.name ?? "?";
    return `${DIRECTION_LABEL[item.direction]}: ${first} → ${last}`;
  }

  function startNew() {
    if (!route) return;
    setEditing({ tripId: null, rows: rowsForRoute(route) });
    setNotice(null);
  }

  async function startEdit(tripId: number, asCopy = false) {
    const result = await apiCall<TripDetail>(`/api/v1/trips/${tripId}?view=base`);
    if (!result.ok) {
      setNotice({ kind: "error", text: result.message });
      return;
    }
    setEditing({
      tripId: asCopy ? null : tripId,
      rows: result.data.stops.map((item) => ({
        stop_id: item.stop.id,
        name: item.stop.name,
        arrival_time: item.arrival_time,
        arrival_next_day: item.arrival_day_offset > 0,
        departure_time: item.departure_time,
        departure_next_day: item.departure_day_offset > 0,
      })),
    });
    setNotice(null);
  }

  async function deleteTrip(tripId: number) {
    const result = await apiCall<void>(`/api/v1/trips/${tripId}`, "DELETE");
    if (result.ok) {
      setNotice({ kind: "success", text: `Spoj #${tripId} byl smazán i s jízdním řádem.` });
      if (editing?.tripId === tripId) setEditing(null);
      if (lineId !== null) await loadLine(lineId);
    } else setNotice({ kind: "error", text: result.message });
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-6 py-10">
      <PageHeader
        title="Spoje"
        description="Spoje jezdí po trasách linek. Ke každému spoji patří jízdní řád – příjezd a odjezd na každé zastávce trasy."
      />

      {notice && <Alert kind={notice.kind}>{notice.text}</Alert>}
      {loadError && <Alert kind="error">{loadError}</Alert>}
      {!lines && !loadError && <LoadingRow />}

      {lines && (
        <Panel title="Výběr trasy">
          {lines.length === 0 ? (
            <p className="text-sm text-brand-black/60">Nejdřív vytvořte linku a trasu v sekci Linky.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Linka"
                value={String(lineId ?? "")}
                onChange={(value) => setLineId(Number(value))}
                options={lines.map((item) => ({ value: String(item.id), label: `${item.number} – ${item.name}` }))}
              />
              {line && line.routes.length > 0 && (
                <SelectField
                  label="Trasa"
                  value={String(routeId ?? "")}
                  onChange={(value) => {
                    const nextRoute = line.routes.find((item) => item.id === Number(value));
                    setRouteId(Number(value));
                    // Rozpracovaný nový spoj přepneme na zastávky nové trasy
                    // (v jejím pořadí); úpravu existujícího spoje zavřeme.
                    setEditing(
                      editing && editing.tripId === null && nextRoute
                        ? { tripId: null, rows: rowsForRoute(nextRoute) }
                        : null
                    );
                  }}
                  options={line.routes.map((item) => ({ value: String(item.id), label: routeLabel(item) }))}
                />
              )}
            </div>
          )}
          {line && line.routes.length === 0 && (
            <p className="mt-4 text-sm text-brand-black/60">Linka nemá žádnou trasu. Přidejte ji v sekci Linky.</p>
          )}
        </Panel>
      )}

      {route && (
        <TripGenerator
          key={`generator-${route.id}`}
          routeId={route.id}
          stops={route.stops}
          onSaved={async (result) => {
            setNotice({ kind: "success", text: `Bylo uloženo ${result.trips.length} spojů; ${result.skipped.length} odjezdů se přeskočilo.` });
            if (lineId !== null) await loadLine(lineId);
          }}
        />
      )}
      {editing && route && (
        <TimetableEditor
          key={`${editing.tripId}-${routeId}`}
          routeId={route.id}
          tripId={editing.tripId}
          initialRows={editing.rows}
          onCancel={() => setEditing(null)}
          onSaved={async (saved) => {
            setEditing(null);
            setNotice({
              kind: "success",
              text: editing.tripId ? `Spoj #${saved.id} je uložený.` : `Spoj #${saved.id} s odjezdem v ${saved.departure_time} byl přidán.`,
            });
            if (lineId !== null) await loadLine(lineId);
          }}
        />
      )}

      {route && (
        <Panel title={`Spoje trasy (${routeTrips.length})`}>
          {!trips && <LoadingRow />}
          {trips && routeTrips.length === 0 && (
            <p className="text-sm text-brand-black/60">Po této trase zatím nejede žádný spoj.</p>
          )}
          <ul className="divide-y divide-brand-blue/10">
            {routeTrips.map((trip) => (
              <li key={trip.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="w-16 text-lg font-semibold text-brand-blue-dark">
                  {trip.departure_time}
                </span>
                <span className="flex-1 text-sm text-brand-black/80">
                  #{trip.id} · {trip.origin.name} → {trip.destination.name}
                </span>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => startEdit(trip.id)}>Upravit</Button>
                  <Button variant="secondary" onClick={() => startEdit(trip.id, true)}>Kopírovat</Button>
                  <DeleteButton onConfirm={() => deleteTrip(trip.id)} />
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-4">
            <Button onClick={startNew} disabled={editing !== null}>+ Přidat spoj</Button>
          </div>
        </Panel>
      )}
    </div>
  );
}

function TimetableEditor({
  routeId,
  tripId,
  initialRows,
  onCancel,
  onSaved,
}: {
  routeId: number;
  tripId: number | null;
  initialRows: Row[];
  onCancel: () => void;
  onSaved: (trip: TripDetail) => Promise<void>;
}) {
  const [rows, setRows] = useState<Row[]>(initialRows);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [shift, setShift] = useState("30");
  const [saving, setSaving] = useState(false);

  function update(index: number, patch: Partial<Row>) {
    setRows(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  // Posune všechny časy o zadaný počet minut (i přes půlnoc) -- hodí se
  // pro „další spoj o půl hodiny později“.
  function shiftAll() {
    const minutes = Number(shift);
    if (!Number.isInteger(minutes)) return;
    setRows(
      rows.map((row) => {
        const arrival = fromMinutes(toMinutes(row.arrival_time, row.arrival_next_day) + minutes);
        const departure = fromMinutes(toMinutes(row.departure_time, row.departure_next_day) + minutes);
        return {
          ...row,
          arrival_time: arrival.time,
          arrival_next_day: arrival.nextDay,
          departure_time: departure.time,
          departure_next_day: departure.nextDay,
        };
      })
    );
  }

  async function save() {
    const check = validateRows(rows);
    setErrors(check.errors);
    setFormError(check.message);
    if (check.message) return;

    setSaving(true);
    const body = {
      route_id: routeId,
      stops: rows.map((row) => ({
        stop_id: row.stop_id,
        arrival_time: row.arrival_time,
        arrival_day_offset: row.arrival_next_day ? 1 : 0,
        departure_time: row.departure_time,
        departure_day_offset: row.departure_next_day ? 1 : 0,
      })),
    };
    const result = tripId
      ? await apiCall<TripDetail>(`/api/v1/trips/${tripId}`, "PUT", body)
      : await apiCall<TripDetail>("/api/v1/trips", "POST", body);
    setSaving(false);

    if (result.ok) {
      await onSaved(result.data);
      return;
    }
    // Chyby ze serveru ("stops[1].arrival_time") převedeme na řádky.
    const rowErrors: FieldErrors = {};
    for (const [field, message] of Object.entries(result.fields)) {
      const match = /^stops\[(\d+)\]/.exec(field);
      rowErrors[match ? `row${match[1]}` : "general"] = message;
    }
    setErrors(rowErrors);
    setFormError(rowErrors.general ? `${result.message} (${rowErrors.general})` : result.message);
  }

  const timeInput =
    "w-28 rounded-lg border border-brand-blue/20 px-2 py-1 text-sm outline-none focus:border-brand-blue";

  return (
    <Panel title={tripId ? `Jízdní řád spoje #${tripId}` : "Nový spoj"}>
      <div className="mb-4 flex flex-wrap items-end gap-2 text-sm">
        <label className="font-medium text-brand-black">
          Posunout všechny časy o
          <input
            type="number"
            value={shift}
            onChange={(e) => setShift(e.target.value)}
            className="ml-2 w-20 rounded-lg border border-brand-blue/20 px-2 py-1 outline-none focus:border-brand-blue"
          />
          <span className="ml-1 font-normal">min</span>
        </label>
        <Button variant="secondary" onClick={shiftAll}>Posunout</Button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-brand-black/60">
              <th className="py-2 pr-2">#</th>
              <th className="py-2 pr-2">Zastávka</th>
              <th className="py-2 pr-2">Příjezd</th>
              <th className="py-2 pr-2">Odjezd</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.stop_id} className="border-t border-brand-blue/10 align-top">
                <td className="py-2 pr-2 text-brand-black/60">{index + 1}.</td>
                <td className="py-2 pr-2">
                  {row.name}
                  {errors[`row${index}`] && (
                    <p className="mt-1 text-xs text-red-700">{errors[`row${index}`]}</p>
                  )}
                </td>
                <td className="py-2 pr-2">
                  <input type="time" aria-label={`Příjezd – ${row.name}`} value={row.arrival_time}
                    onChange={(e) => update(index, { arrival_time: e.target.value })} className={timeInput} />
                  <label className="mt-1 flex items-center gap-1 text-xs text-brand-black/70">
                    <input type="checkbox" checked={row.arrival_next_day}
                      onChange={(e) => update(index, { arrival_next_day: e.target.checked })} />
                    +1 den
                  </label>
                </td>
                <td className="py-2 pr-2">
                  <input type="time" aria-label={`Odjezd – ${row.name}`} value={row.departure_time}
                    onChange={(e) => update(index, { departure_time: e.target.value })} className={timeInput} />
                  <label className="mt-1 flex items-center gap-1 text-xs text-brand-black/70">
                    <input type="checkbox" checked={row.departure_next_day}
                      onChange={(e) => update(index, { departure_next_day: e.target.checked })} />
                    +1 den
                  </label>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-brand-black/60">
        „+1 den“ zaškrtněte u časů po půlnoci (např. spoj ve 23:52 dojede v 00:14 dalšího dne).
      </p>

      {formError && <div className="mt-4"><Alert kind="error">{formError}</Alert></div>}

      <div className="mt-4 flex gap-2">
        <Button onClick={save} disabled={saving}>{saving ? "Ukládám…" : tripId ? "Uložit spoj" : "Přidat spoj"}</Button>
        <Button variant="secondary" onClick={onCancel} disabled={saving}>Zrušit</Button>
      </div>
    </Panel>
  );
}
