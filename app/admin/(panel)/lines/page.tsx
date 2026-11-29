"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  Alert,
  apiCall,
  Button,
  DeleteButton,
  LoadingRow,
  PageHeader,
  Panel,
  SelectField,
  TextField,
  type FieldErrors,
} from "@/components/admin/ui";

type Line = { id: number; number: string; name: string; type: string; color: string };
type Direction = "outbound" | "inbound";
type RouteStop = { stop_order: number; stop: { id: number; name: string } };
type Route = { id: number; line_id: number; direction: Direction; stops: RouteStop[] };
type LineDetail = Line & { routes: Route[] };
type StopOption = { id: number; name: string };
type TripSummary = { id: number; route_id: number };

type LineForm = Omit<Line, "id">;
const EMPTY_LINE: LineForm = { number: "", name: "", type: "bus", color: "#0070BB" };

const DIRECTION_LABEL: Record<Direction, string> = {
  outbound: "Tam (outbound)",
  inbound: "Zpět (inbound)",
};

function validateLine(form: LineForm): FieldErrors {
  const errors: FieldErrors = {};
  if (!form.number.trim()) errors.number = "Vyplňte označení linky.";
  else if (form.number.length > 20) errors.number = "Označení může mít nejvýše 20 znaků.";
  if (!form.name.trim()) errors.name = "Vyplňte název linky.";
  else if (form.name.length > 255) errors.name = "Název může mít nejvýše 255 znaků.";
  if (!form.type.trim()) errors.type = "Vyplňte typ linky.";
  else if (form.type.length > 50) errors.type = "Typ může mít nejvýše 50 znaků.";
  if (!/^#[0-9A-Fa-f]{6}$/.test(form.color)) errors.color = "Barva musí být ve tvaru #RRGGBB.";
  return errors;
}

function LineBadge({ line }: { line: Pick<Line, "number" | "color"> }) {
  return (
    <span
      className="inline-flex min-w-9 justify-center rounded-md px-2 py-0.5 text-sm font-semibold text-white"
      style={{ backgroundColor: line.color }}
    >
      {line.number}
    </span>
  );
}

export default function AdminLinesPage() {
  const [lines, setLines] = useState<Line[] | null>(null);
  const [stops, setStops] = useState<StopOption[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const loadLines = useCallback(async () => {
    const [linesResult, stopsResult] = await Promise.all([
      apiCall<Line[]>("/api/v1/lines"),
      apiCall<StopOption[]>("/api/v1/stops"),
    ]);
    if (linesResult.ok) setLines(linesResult.data);
    else setLoadError(linesResult.message);
    if (stopsResult.ok) setStops(stopsResult.data.map(({ id, name }) => ({ id, name })));
  }, []);

  useEffect(() => {
    loadLines();
  }, [loadLines]);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-6 py-10">
      <PageHeader
        title="Linky a trasy"
        description="Linky s jejich barvou a typem a trasy – směr a zastávky v pořadí."
        action={
          <Button
            onClick={() => {
              setCreating(true);
              setSelectedId(null);
              setNotice(null);
            }}
          >
            + Přidat linku
          </Button>
        }
      />

      {notice && <Alert kind={notice.kind}>{notice.text}</Alert>}

      {creating && (
        <Panel title="Nová linka">
          <LineEditor
            initial={EMPTY_LINE}
            submitLabel="Přidat linku"
            onCancel={() => setCreating(false)}
            onSave={async (form) => {
              const result = await apiCall<Line>("/api/v1/lines", "POST", form);
              if (result.ok) {
                setCreating(false);
                setNotice({ kind: "success", text: `Linka ${result.data.number} byla přidána. Teď jí můžete přidat trasy.` });
                await loadLines();
                setSelectedId(result.data.id);
              }
              return result;
            }}
          />
        </Panel>
      )}

      <div className="grid gap-6 md:grid-cols-[16rem_1fr]">
        <Panel title={lines ? `Linky (${lines.length})` : "Linky"}>
          {loadError && <Alert kind="error">{loadError}</Alert>}
          {!lines && !loadError && <LoadingRow />}
          {lines && lines.length === 0 && <p className="text-sm text-brand-black/60">Zatím tu nejsou žádné linky.</p>}
          <ul className="space-y-1">
            {lines?.map((line) => (
              <li key={line.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(line.id);
                    setCreating(false);
                    setNotice(null);
                  }}
                  className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm transition ${
                    selectedId === line.id ? "bg-brand-blue/10" : "hover:bg-brand-blue/5"
                  }`}
                >
                  <LineBadge line={line} />
                  <span className="truncate">{line.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>

        {selectedId !== null ? (
          <LineDetailPanel
            key={selectedId}
            lineId={selectedId}
            stops={stops}
            onLineChanged={loadLines}
            onLineDeleted={async (line) => {
              setSelectedId(null);
              setNotice({ kind: "success", text: `Linka ${line.number} byla smazána.` });
              await loadLines();
            }}
          />
        ) : (
          <Panel title="Detail linky">
            <p className="text-sm text-brand-black/60">Vyberte linku vlevo, nebo přidejte novou.</p>
          </Panel>
        )}
      </div>
    </div>
  );
}

function LineEditor({
  initial,
  submitLabel,
  onSave,
  onCancel,
}: {
  initial: LineForm;
  submitLabel: string;
  onSave: (form: LineForm) => Promise<{ ok: boolean; message?: string; fields?: FieldErrors }>;
  onCancel?: () => void;
}) {
  const [form, setForm] = useState<LineForm>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const clientErrors = validateLine(form);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) {
      setFormError("Opravte prosím označená pole.");
      return;
    }
    setSaving(true);
    const payload = { ...form, number: form.number.trim(), name: form.name.trim(), type: form.type.trim() };
    const result = await onSave(payload);
    setSaving(false);
    if (!result.ok) {
      setErrors(result.fields ?? {});
      setFormError(result.message ?? "Uložení se nepodařilo.");
    } else {
      setFormError(null);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Označení *" name="number" value={form.number} maxLength={20}
          onChange={(number) => setForm({ ...form, number })} error={errors.number} />
        <TextField label="Název *" name="name" value={form.name} maxLength={255}
          onChange={(name) => setForm({ ...form, name })} error={errors.name} />
        <TextField label="Typ *" name="type" value={form.type} maxLength={50} list="line-types"
          hint="Např. bus, tram, metro, náhradní doprava"
          onChange={(type) => setForm({ ...form, type })} error={errors.type} />
        <div>
          <TextField label="Barva *" name="color" value={form.color}
            onChange={(color) => setForm({ ...form, color })} error={errors.color} />
          <input
            type="color"
            aria-label="Vybrat barvu"
            value={/^#[0-9A-Fa-f]{6}$/.test(form.color) ? form.color : "#000000"}
            onChange={(e) => setForm({ ...form, color: e.target.value.toUpperCase() })}
            className="mt-2 h-8 w-16 cursor-pointer rounded border border-brand-blue/20"
          />
        </div>
      </div>
      <datalist id="line-types">
        <option value="bus" />
        <option value="tram" />
        <option value="metro" />
        <option value="replacement" />
      </datalist>

      {formError && <Alert kind="error">{formError}</Alert>}

      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>{saving ? "Ukládám…" : submitLabel}</Button>
        {onCancel && <Button variant="secondary" onClick={onCancel} disabled={saving}>Zrušit</Button>}
      </div>
    </form>
  );
}

function LineDetailPanel({
  lineId,
  stops,
  onLineChanged,
  onLineDeleted,
}: {
  lineId: number;
  stops: StopOption[];
  onLineChanged: () => Promise<void>;
  onLineDeleted: (line: Line) => Promise<void>;
}) {
  const [line, setLine] = useState<LineDetail | null>(null);
  const [tripCounts, setTripCounts] = useState<Record<number, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  // null = editor tras zavřený, "new" = nová trasa, číslo = úprava trasy
  const [editingRoute, setEditingRoute] = useState<"new" | number | null>(null);

  const load = useCallback(async () => {
    const [detail, trips] = await Promise.all([
      apiCall<LineDetail>(`/api/v1/lines/${lineId}`),
      apiCall<TripSummary[]>(`/api/v1/lines/${lineId}/trips`),
    ]);
    if (detail.ok) setLine(detail.data);
    else setError(detail.message);
    if (trips.ok) {
      const counts: Record<number, number> = {};
      for (const trip of trips.data) counts[trip.route_id] = (counts[trip.route_id] ?? 0) + 1;
      setTripCounts(counts);
    }
  }, [lineId]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <Panel title="Detail linky"><Alert kind="error">{error}</Alert></Panel>;
  if (!line) return <Panel title="Detail linky"><LoadingRow /></Panel>;

  async function deleteLine() {
    const result = await apiCall<void>(`/api/v1/lines/${lineId}`, "DELETE");
    if (result.ok) await onLineDeleted(line!);
    else if (result.status === 409) {
      setNotice({ kind: "error", text: "Linku nelze smazat, dokud má trasy. Nejdřív smažte všechny její trasy níže." });
    } else setNotice({ kind: "error", text: result.message });
  }

  async function deleteRoute(route: Route) {
    const result = await apiCall<void>(`/api/v1/routes/${route.id}`, "DELETE");
    if (result.ok) {
      setNotice({ kind: "success", text: "Trasa byla smazána." });
      await load();
    } else if (result.status === 409) {
      setNotice({ kind: "error", text: "Po trase jezdí spoje, proto ji nelze smazat. Nejdřív smažte její spoje v sekci Spoje." });
    } else setNotice({ kind: "error", text: result.message });
  }

  return (
    <div className="space-y-6">
      <Panel title={`Linka ${line.number}`}>
        {notice && <div className="mb-4"><Alert kind={notice.kind}>{notice.text}</Alert></div>}
        <LineEditor
          initial={{ number: line.number, name: line.name, type: line.type, color: line.color }}
          submitLabel="Uložit linku"
          onSave={async (form) => {
            const result = await apiCall<Line>(`/api/v1/lines/${lineId}`, "PUT", form);
            if (result.ok) {
              setNotice({ kind: "success", text: "Změny linky jsou uložené." });
              await Promise.all([load(), onLineChanged()]);
            }
            return result;
          }}
        />
        <div className="mt-4 border-t border-brand-blue/10 pt-4">
          <DeleteButton label="Smazat linku" onConfirm={deleteLine} />
        </div>
      </Panel>

      <Panel title={`Trasy (${line.routes.length})`}>
        {line.routes.length === 0 && (
          <p className="text-sm text-brand-black/60">Linka zatím nemá žádnou trasu.</p>
        )}
        <ul className="space-y-4">
          {line.routes.map((route) => (
            <li key={route.id} className="rounded-xl border border-brand-blue/10 p-4">
              {editingRoute === route.id ? (
                <RouteEditor
                  lineId={lineId}
                  route={route}
                  stops={stops}
                  locked={(tripCounts[route.id] ?? 0) > 0}
                  onCancel={() => setEditingRoute(null)}
                  onSaved={async () => {
                    setEditingRoute(null);
                    setNotice({ kind: "success", text: "Trasa je uložená." });
                    await load();
                  }}
                />
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium text-brand-black">
                      Trasa #{route.id} · {DIRECTION_LABEL[route.direction]}
                      <span className="ml-2 text-xs font-normal text-brand-black/60">
                        {tripCounts[route.id] ?? 0} spojů
                      </span>
                      {(tripCounts[route.id] ?? 0) > 0 && (
                        <span className="ml-2 rounded-full bg-brand-blue/10 px-2 py-0.5 text-xs font-normal text-brand-blue-dark">
                          🔒 zastávky nelze měnit – po trase jezdí spoje
                        </span>
                      )}
                    </p>
                    <div className="flex gap-2">
                      <Button variant="secondary" onClick={() => setEditingRoute(route.id)}>Upravit</Button>
                      <DeleteButton onConfirm={() => deleteRoute(route)} />
                    </div>
                  </div>
                  <ol className="mt-2 flex flex-wrap items-center gap-1 text-sm text-brand-black/80">
                    {route.stops.map((item, index) => (
                      <li key={item.stop.id} className="flex items-center gap-1">
                        <span className="rounded bg-brand-blue/5 px-2 py-0.5">
                          {item.stop_order}. {item.stop.name}
                        </span>
                        {index < route.stops.length - 1 && <span aria-hidden>→</span>}
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </li>
          ))}
        </ul>

        <div className="mt-4">
          {editingRoute === "new" ? (
            <div className="rounded-xl border border-brand-blue/20 p-4">
              <RouteEditor
                lineId={lineId}
                route={null}
                stops={stops}
                locked={false}
                onCancel={() => setEditingRoute(null)}
                onSaved={async () => {
                  setEditingRoute(null);
                  setNotice({ kind: "success", text: "Trasa byla přidána." });
                  await load();
                }}
              />
            </div>
          ) : (
            <Button onClick={() => setEditingRoute("new")}>+ Přidat trasu</Button>
          )}
        </div>
      </Panel>
    </div>
  );
}

function RouteEditor({
  lineId,
  route,
  stops,
  locked,
  onCancel,
  onSaved,
}: {
  lineId: number;
  route: Route | null;
  stops: StopOption[];
  // Po trase jezdí spoje -> zastávky ani pořadí nejde měnit, jen směr.
  locked: boolean;
  onCancel: () => void;
  onSaved: () => Promise<void>;
}) {
  const [direction, setDirection] = useState<Direction>(route?.direction ?? "outbound");
  const [stopIds, setStopIds] = useState<number[]>(route?.stops.map((item) => item.stop.id) ?? []);
  const [toAdd, setToAdd] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const nameOf = (id: number) => stops.find((stop) => stop.id === id)?.name ?? `Zastávka #${id}`;
  const available = stops.filter((stop) => !stopIds.includes(stop.id));

  function move(index: number, delta: number) {
    const next = [...stopIds];
    const target = index + delta;
    [next[index], next[target]] = [next[target], next[index]];
    setStopIds(next);
  }

  async function save() {
    if (stopIds.length < 2) {
      setErrors({ stop_ids: "Trasa musí mít aspoň dvě zastávky." });
      setFormError("Opravte prosím označená pole.");
      return;
    }
    setSaving(true);
    const body = { line_id: lineId, direction, stop_ids: stopIds };
    const result = route
      ? await apiCall<Route>(`/api/v1/routes/${route.id}`, "PUT", body)
      : await apiCall<Route>("/api/v1/routes", "POST", body);
    setSaving(false);
    if (result.ok) {
      await onSaved();
      return;
    }
    setErrors(result.fields);
    setFormError(
      result.status === 409
        ? "Po trase už jezdí spoje, proto nejde měnit její zastávky ani pořadí. Změnit můžete jen směr."
        : result.message
    );
  }

  return (
    <div className="space-y-4">
      <p className="font-medium text-brand-black">{route ? `Úprava trasy #${route.id}` : "Nová trasa"}</p>
      <div className="sm:w-64">
        <SelectField
          label="Směr"
          value={direction}
          onChange={(value) => setDirection(value as Direction)}
          options={[
            { value: "outbound", label: DIRECTION_LABEL.outbound },
            { value: "inbound", label: DIRECTION_LABEL.inbound },
          ]}
          error={errors.direction}
        />
      </div>

      <div>
        <p className="text-sm font-medium text-brand-black">Zastávky v pořadí</p>
        {locked && (
          <p className="mt-1 text-xs text-brand-black/60">
            Po trase jezdí spoje, takže zastávky ani jejich pořadí nejde měnit.
          </p>
        )}
        <ol className="mt-2 space-y-1">
          {stopIds.map((id, index) => (
            <li key={id} className="flex items-center gap-2 rounded-lg bg-brand-blue/5 px-3 py-1.5 text-sm">
              <span className="w-6 text-brand-black/60">{index + 1}.</span>
              <span className="flex-1">{nameOf(id)}</span>
              {!locked && (
                <>
                  <Button variant="secondary" aria-label="Posunout nahoru" disabled={index === 0} onClick={() => move(index, -1)}>↑</Button>
                  <Button variant="secondary" aria-label="Posunout dolů" disabled={index === stopIds.length - 1} onClick={() => move(index, 1)}>↓</Button>
                  <Button variant="danger" aria-label="Odebrat ze trasy" onClick={() => setStopIds(stopIds.filter((s) => s !== id))}>✕</Button>
                </>
              )}
            </li>
          ))}
        </ol>
        {stopIds.length === 0 && <p className="mt-1 text-sm text-brand-black/60">Zatím žádné zastávky.</p>}
        {errors.stop_ids && <p className="mt-1 text-xs text-red-700">{errors.stop_ids}</p>}

        {!locked && (
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div className="w-64">
              <SelectField
                label="Přidat zastávku na konec"
                value={toAdd}
                onChange={setToAdd}
                options={[{ value: "", label: "— vyberte zastávku —" }, ...available.map((stop) => ({ value: String(stop.id), label: stop.name }))]}
              />
            </div>
            <Button
              variant="secondary"
              disabled={!toAdd}
              onClick={() => {
                setStopIds([...stopIds, Number(toAdd)]);
                setToAdd("");
              }}
            >
              Přidat
            </Button>
          </div>
        )}
      </div>

      {formError && <Alert kind="error">{formError}</Alert>}

      <div className="flex gap-2">
        <Button onClick={save} disabled={saving}>{saving ? "Ukládám…" : route ? "Uložit trasu" : "Přidat trasu"}</Button>
        <Button variant="secondary" onClick={onCancel} disabled={saving}>Zrušit</Button>
      </div>
    </div>
  );
}
