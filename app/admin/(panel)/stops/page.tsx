"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  apiCall,
  Button,
  CheckboxField,
  DeleteButton,
  LoadingRow,
  PageHeader,
  Panel,
  TextField,
  type FieldErrors,
} from "@/components/admin/ui";

type Stop = {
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

// Formulář drží všechno jako text/boolean; čísla převádíme až při uložení.
type StopForm = {
  name: string;
  image_url: string;
  x: string;
  y: string;
  wheelchair_accessible: boolean;
  has_shelter: boolean;
  has_ticket_machine: boolean;
  has_bench: boolean;
  has_display: boolean;
};

const EMPTY_FORM: StopForm = {
  name: "",
  image_url: "",
  x: "",
  y: "",
  wheelchair_accessible: false,
  has_shelter: false,
  has_ticket_machine: false,
  has_bench: false,
  has_display: false,
};

function toForm(stop: Stop): StopForm {
  return {
    name: stop.name,
    image_url: stop.image_url ?? "",
    x: stop.x === null ? "" : String(stop.x),
    y: stop.y === null ? "" : String(stop.y),
    wheelchair_accessible: stop.wheelchair_accessible,
    has_shelter: stop.has_shelter,
    has_ticket_machine: stop.has_ticket_machine,
    has_bench: stop.has_bench,
    has_display: stop.has_display,
  };
}

// Kontrola ve formuláři -- stejná pravidla jako na serveru, jen česky
// a hned. Server je ale stejně ověří znovu (může na něj volat kdokoliv).
function validate(form: StopForm): FieldErrors {
  const errors: FieldErrors = {};
  if (!form.name.trim()) errors.name = "Vyplňte název zastávky.";
  else if (form.name.length > 255) errors.name = "Název může mít nejvýše 255 znaků.";
  if (form.image_url.length > 255) errors.image_url = "Adresa obrázku může mít nejvýše 255 znaků.";
  else if (form.image_url && !/^(https?:\/\/\S+|\/(?!\/)\S*)$/.test(form.image_url)) {
    errors.image_url = "Zadejte adresu začínající http://, https:// nebo /.";
  }
  for (const key of ["x", "y"] as const) {
    if (form[key].trim() && !Number.isFinite(Number(form[key].replace(",", ".")))) {
      errors[key] = "Zadejte číslo, nebo nechte prázdné.";
    }
  }
  return errors;
}

function toPayload(form: StopForm) {
  const num = (value: string) => (value.trim() ? Number(value.replace(",", ".")) : null);
  return {
    name: form.name.trim(),
    image_url: form.image_url.trim() || null,
    wheelchair_accessible: form.wheelchair_accessible,
    has_shelter: form.has_shelter,
    has_ticket_machine: form.has_ticket_machine,
    x: num(form.x),
    y: num(form.y),
    has_bench: form.has_bench,
    has_display: form.has_display,
  };
}

const FLAGS: { key: keyof StopForm & keyof Stop; label: string }[] = [
  { key: "wheelchair_accessible", label: "Bezbariérová" },
  { key: "has_shelter", label: "Přístřešek" },
  { key: "has_ticket_machine", label: "Automat na jízdenky" },
  { key: "has_bench", label: "Lavička" },
  { key: "has_display", label: "Informační displej" },
];

export default function AdminStopsPage() {
  const [stops, setStops] = useState<Stop[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  // null = formulář zavřený, "new" = nová zastávka, číslo = úprava
  const [editing, setEditing] = useState<"new" | number | null>(null);
  const [form, setForm] = useState<StopForm>(EMPTY_FORM);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    const result = await apiCall<Stop[]>("/api/v1/stops");
    if (result.ok) {
      setStops(result.data);
      setLoadError(null);
    } else {
      setLoadError(result.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!stops) return [];
    return q ? stops.filter((stop) => stop.name.toLowerCase().includes(q)) : stops;
  }, [stops, query]);

  function openNew() {
    setEditing("new");
    setForm(EMPTY_FORM);
    setErrors({});
    setFormError(null);
    setNotice(null);
  }

  function openEdit(stop: Stop) {
    setEditing(stop.id);
    setForm(toForm(stop));
    setErrors({});
    setFormError(null);
    setNotice(null);
  }

  function closeForm() {
    setEditing(null);
    setErrors({});
    setFormError(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const clientErrors = validate(form);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) {
      setFormError("Opravte prosím označená pole.");
      return;
    }

    setSaving(true);
    setFormError(null);
    const result =
      editing === "new"
        ? await apiCall<Stop>("/api/v1/stops", "POST", toPayload(form))
        : await apiCall<Stop>(`/api/v1/stops/${editing}`, "PUT", toPayload(form));
    setSaving(false);

    if (!result.ok) {
      setErrors(result.fields);
      setFormError(result.message);
      return;
    }

    setNotice({
      kind: "success",
      text: editing === "new" ? `Zastávka „${result.data.name}“ byla přidána.` : `Změny zastávky „${result.data.name}“ jsou uložené.`,
    });
    closeForm();
    await load();
  }

  async function handleDelete(stop: Stop) {
    const result = await apiCall<void>(`/api/v1/stops/${stop.id}`, "DELETE");
    if (result.ok) {
      setNotice({ kind: "success", text: `Zastávka „${stop.name}“ byla smazána.` });
      if (editing === stop.id) closeForm();
      await load();
    } else if (result.status === 409) {
      const lines = ((result.body as { lines?: { number: string }[] })?.lines ?? [])
        .map((line) => line.number)
        .join(", ");
      setNotice({
        kind: "error",
        text: `Zastávku „${stop.name}“ nelze smazat, protože leží na trasách linek ${lines}. Nejdřív ji z těchto tras odeberte v sekci Linky.`,
      });
    } else {
      setNotice({ kind: "error", text: result.message });
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-6 py-10">
      <PageHeader
        title="Zastávky"
        description="Přidávání, úprava a mazání zastávek. Změny se hned projeví na webu i v jízdních řádech."
        action={<Button onClick={openNew}>+ Přidat zastávku</Button>}
      />

      {notice && <Alert kind={notice.kind}>{notice.text}</Alert>}

      {editing !== null && (
        <Panel title={editing === "new" ? "Nová zastávka" : `Úprava zastávky #${editing}`}>
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Název *" name="name" value={form.name} maxLength={255}
                onChange={(name) => setForm({ ...form, name })} error={errors.name} />
              <TextField label="Adresa obrázku" name="image_url" value={form.image_url}
                hint="Nepovinné. Např. https://… nebo /images/stops/…"
                onChange={(image_url) => setForm({ ...form, image_url })} error={errors.image_url} />
              <TextField label="Poloha na mapě – x" name="x" value={form.x} inputMode="decimal"
                hint="Nechte prázdné, když polohu neznáte."
                onChange={(x) => setForm({ ...form, x })} error={errors.x} />
              <TextField label="Poloha na mapě – y" name="y" value={form.y} inputMode="decimal"
                onChange={(y) => setForm({ ...form, y })} error={errors.y} />
            </div>

            <fieldset>
              <legend className="text-sm font-medium text-brand-black">Vybavení</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {FLAGS.map((flag) => (
                  <CheckboxField key={flag.key} label={flag.label} checked={form[flag.key] as boolean}
                    error={errors[flag.key]}
                    onChange={(value) => setForm({ ...form, [flag.key]: value })} />
                ))}
              </div>
            </fieldset>

            {formError && <Alert kind="error">{formError}</Alert>}

            <div className="flex gap-2">
              <Button type="submit" disabled={saving}>
                {saving ? "Ukládám…" : editing === "new" ? "Přidat zastávku" : "Uložit změny"}
              </Button>
              <Button variant="secondary" onClick={closeForm} disabled={saving}>
                Zrušit
              </Button>
            </div>
          </form>
        </Panel>
      )}

      <Panel title={stops ? `Seznam zastávek (${stops.length})` : "Seznam zastávek"}>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Hledat podle názvu…"
          aria-label="Hledat zastávku"
          className="w-full rounded-lg border border-brand-blue/20 px-3 py-2 text-sm outline-none focus:border-brand-blue sm:w-72"
        />

        {loadError && <div className="mt-4"><Alert kind="error">{loadError}</Alert></div>}
        {!stops && !loadError && <LoadingRow />}
        {stops && filtered.length === 0 && (
          <p className="py-6 text-sm text-brand-black/60">
            {stops.length === 0 ? "Zatím tu nejsou žádné zastávky." : "Žádná zastávka neodpovídá hledání."}
          </p>
        )}

        {filtered.length > 0 && (
          <ul className="mt-4 divide-y divide-brand-blue/10">
            {filtered.map((stop) => (
              <li key={stop.id} className="flex flex-wrap items-center gap-4 py-3">
                <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg bg-brand-blue/10">
                  {stop.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={stop.image_url} alt="" className="h-full w-full object-cover" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-brand-black">
                    {stop.name}
                    {stop.is_transfer && (
                      <span className="ml-2 rounded-full bg-brand-green/40 px-2 py-0.5 text-xs">přestupní</span>
                    )}
                  </p>
                  <p className="text-xs text-brand-black/60">
                    #{stop.id} · poloha {stop.x ?? "?"} / {stop.y ?? "?"} ·{" "}
                    {FLAGS.filter((flag) => stop[flag.key]).map((flag) => flag.label.toLowerCase()).join(", ") || "bez vybavení"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" onClick={() => openEdit(stop)}>
                    Upravit
                  </Button>
                  <DeleteButton onConfirm={() => handleDelete(stop)} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
