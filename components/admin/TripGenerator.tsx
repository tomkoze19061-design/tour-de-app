"use client";

import { useState } from "react";
import { Alert, apiCall, Button, Panel, type FieldErrors } from "@/components/admin/ui";

type RouteStop = { stop_order: number; stop: { id: number; name: string } };
type PreviewStop = {
  stop_order: number;
  stop: { id: number; name: string; image_url: string | null };
  arrival_time: string;
  arrival_day_offset: number;
  departure_time: string;
  departure_day_offset: number;
};
type GeneratedTrip = { id: number | null; route_id: number; departure_time: string; stops: PreviewStop[] };
type GenerateResult = {
  dry_run: boolean;
  trips: GeneratedTrip[];
  skipped: { departure_time: string; existing_trip_id: number }[];
};

type Props = { routeId: number; stops: RouteStop[]; onSaved: (result: GenerateResult) => Promise<void> };

export default function TripGenerator({ routeId, stops, onSaved }: Props) {
  const [first, setFirst] = useState("06:00");
  const [last, setLast] = useState("22:00");
  const [interval, setInterval] = useState("15");
  const [dwell, setDwell] = useState("1");
  const [travel, setTravel] = useState(() => stops.slice(1).map(() => "4"));
  const [preview, setPreview] = useState<GenerateResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  function changed(action: () => void) {
    action();
    setPreview(null);
    setError(null);
    setFields({});
  }

  const payload = {
    first_departure: first,
    last_departure: last,
    interval_minutes: Number(interval),
    travel_minutes: travel.map(Number),
    dwell_minutes: Number(dwell),
  };

  async function generate(dryRun: boolean) {
    setBusy(true);
    setError(null);
    setFields({});
    const result = await apiCall<GenerateResult>(
      `/api/v1/routes/${routeId}/trips/generate${dryRun ? "?dry_run=true" : ""}`,
      "POST",
      payload
    );
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      setFields(result.fields);
      return;
    }
    setPreview(result.data);
    if (!dryRun) await onSaved(result.data);
  }

  const inputClass = "mt-1 w-full rounded-lg border border-brand-blue/20 px-3 py-2 text-sm outline-none focus:border-brand-blue";
  const fieldMessages = Object.entries(fields);

  return (
    <Panel title="Generovat spoje v taktu">
      <p className="text-sm text-brand-black/70">
        Zadejte rozsah odjezdů a jízdní dobu každého úseku. Nejdřív si zobrazte náhled; teprve potom lze spoje uložit.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm font-medium">První odjezd
          <input type="time" value={first} onChange={(event) => changed(() => setFirst(event.target.value))} className={inputClass} />
        </label>
        <label className="text-sm font-medium">Poslední odjezd
          <input type="time" value={last} onChange={(event) => changed(() => setLast(event.target.value))} className={inputClass} />
          <span className="mt-1 block text-xs font-normal text-brand-black/60">Je-li dřívější než první, počítá se další den.</span>
        </label>
        <label className="text-sm font-medium">Interval (minuty)
          <input type="number" min="1" max="1440" value={interval} onChange={(event) => changed(() => setInterval(event.target.value))} className={inputClass} />
        </label>
        <label className="text-sm font-medium">Stání na mezizastávce (min)
          <input type="number" min="0" value={dwell} onChange={(event) => changed(() => setDwell(event.target.value))} className={inputClass} />
        </label>
      </div>

      <fieldset className="mt-5">
        <legend className="text-sm font-semibold text-brand-blue-dark">Jízdní doby mezi zastávkami</legend>
        <ol className="mt-2 space-y-2">
          {stops.slice(0, -1).map((item, index) => (
            <li key={`${item.stop.id}-${stops[index + 1].stop.id}`} className="grid items-center gap-2 sm:grid-cols-[1fr_auto_1fr_auto]">
              <span className="text-sm">{item.stop_order}. {item.stop.name}</span>
              <span aria-hidden className="text-brand-black/50">→</span>
              <span className="text-sm">{stops[index + 1].stop_order}. {stops[index + 1].stop.name}</span>
              <label className="flex items-center gap-2 text-sm">
                <input type="number" min="1" value={travel[index] ?? "4"}
                  aria-label={`Jízdní doba ${item.stop.name} – ${stops[index + 1].stop.name} v minutách`}
                  onChange={(event) => changed(() => setTravel((current) => current.map((value, i) => i === index ? event.target.value : value)))}
                  className="w-20 rounded-lg border border-brand-blue/20 px-3 py-2 outline-none focus:border-brand-blue" /> min
              </label>
            </li>
          ))}
        </ol>
      </fieldset>

      {error && <div className="mt-4 space-y-2"><Alert kind="error">{error}</Alert>{fieldMessages.map(([field, message]) => (
        <p key={field} className="text-xs text-red-700">{field}: {message}</p>
      ))}</div>}

      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => generate(true)} disabled={busy}>{busy ? "Počítám…" : "Zobrazit náhled"}</Button>
        <Button onClick={() => generate(false)} disabled={busy || !preview || preview.trips.length === 0}>
          {busy ? "Ukládám…" : `Uložit ${preview?.trips.length ?? 0} spojů`}
        </Button>
      </div>

      {preview && (
        <section className="mt-5 space-y-4" aria-label="Náhled generovaných spojů">
          <Alert kind={preview.dry_run ? "info" : "success"}>
            {preview.dry_run
              ? `Náhled: připraveno ${preview.trips.length} spojů, přeskočeno ${preview.skipped.length}. Zatím nic není uloženo.`
              : `Uloženo ${preview.trips.length} spojů, přeskočeno ${preview.skipped.length}.`}
          </Alert>
          {preview.trips.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-brand-blue/15">
              <ol className="divide-y divide-brand-blue/10">
                {preview.trips.map((trip) => (
                  <li key={`${trip.departure_time}-${trip.id ?? "preview"}`} className="p-3">
                    <p className="font-semibold text-brand-blue-dark">Odjezd {trip.departure_time}{trip.id !== null && ` · spoj #${trip.id}`}</p>
                    <ol className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-brand-black/75">
                      {trip.stops.map((stop) => (
                        <li key={stop.stop.id}>
                          {stop.stop.name}: {stop.arrival_time}{stop.arrival_day_offset ? " (+1 den)" : ""}
                          {stop.departure_time !== stop.arrival_time || stop.departure_day_offset !== stop.arrival_day_offset
                            ? `–${stop.departure_time}${stop.departure_day_offset ? " (+1 den)" : ""}`
                            : ""}
                        </li>
                      ))}
                    </ol>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {preview.skipped.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-brand-blue-dark">Přeskočené odjezdy</h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {preview.skipped.map((item) => (
                  <li key={`${item.departure_time}-${item.existing_trip_id}`} className="rounded-full bg-brand-blue/5 px-3 py-1 text-xs">
                    {item.departure_time} · už existuje spoj #{item.existing_trip_id}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </Panel>
  );
}
