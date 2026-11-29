"use client";

import { useState, type ReactNode } from "react";
import { adminFetch } from "@/lib/adminSession";

// Společné stavební prvky stránek administrace (tlačítka, pole formuláře,
// hlášky) a práce s odpověďmi REST API. Vzhled drží brand manuál:
// modrá pro akce, zelená pro úspěch, červená jen pro chyby a mazání.

export type FieldErrors = Record<string, string>;

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string; fields: FieldErrors; body?: unknown };

// Zavolá REST API s tokenem správce a odpověď převede na výsledek,
// se kterým umí formuláře pracovat: data, nebo chybu s textem a
// chybami u jednotlivých polí (z "details" odpovědi 422).
export async function apiCall<T>(
  url: string,
  method: "GET" | "POST" | "PUT" | "DELETE" = "GET",
  body?: unknown
): Promise<ApiResult<T>> {
  try {
    const res = await adminFetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    if (res.status === 204) return { ok: true, data: undefined as T };
    const json = await res.json().catch(() => null);
    if (res.ok) return { ok: true, data: json as T };

    const fields: FieldErrors = {};
    for (const detail of (json?.details ?? []) as { field: string; message: string }[]) {
      fields[detail.field] = detail.message;
    }
    return {
      ok: false,
      status: res.status,
      message: describeError(res.status, json?.error),
      fields,
      body: json,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      message: "Server je nedostupný. Zkontrolujte připojení a zkuste to znovu.",
      fields: {},
    };
  }
}

function describeError(status: number, serverMessage?: string): string {
  switch (status) {
    case 400:
    case 422:
      return "Některé údaje nejsou vyplněné správně. Opravte označená pole.";
    case 401:
      return "Přihlášení vypršelo. Přihlaste se prosím znovu.";
    case 404:
      return "Záznam už neexistuje – mezitím ho mohl někdo smazat.";
    case 409:
      return serverMessage ?? "Záznam nelze změnit, protože na něm závisí jiná data.";
    default:
      return "Něco se pokazilo na serveru. Zkuste to prosím znovu.";
  }
}

const buttonStyles = {
  primary: "bg-brand-blue text-brand-white hover:bg-brand-blue-dark",
  secondary: "border border-brand-blue/30 text-brand-blue-dark hover:bg-brand-blue/10",
  danger: "border border-red-200 text-red-700 hover:bg-red-50",
  dangerSolid: "bg-red-600 text-white hover:bg-red-700",
} as const;

export function Button({
  variant = "primary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof buttonStyles }) {
  return (
    <button
      type="button"
      {...props}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:opacity-60 ${buttonStyles[variant]} ${className}`}
    />
  );
}

export function PageHeader({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold text-brand-blue-dark">{title}</h1>
        <p className="mt-1 text-sm text-brand-black/70">{description}</p>
      </div>
      {action}
    </div>
  );
}

export function Alert({ kind, children }: { kind: "error" | "success" | "info"; children: ReactNode }) {
  const styles = {
    error: "border-red-200 bg-red-50 text-red-700",
    success: "border-brand-green bg-brand-green/20 text-brand-black",
    info: "border-brand-blue/20 bg-brand-blue/5 text-brand-blue-dark",
  }[kind];
  return (
    <p role={kind === "error" ? "alert" : "status"} className={`rounded-lg border px-4 py-2 text-sm ${styles}`}>
      {children}
    </p>
  );
}

const inputClass =
  "mt-1 w-full rounded-lg border px-3 py-2 text-sm text-brand-black outline-none focus:border-brand-blue";

export function TextField({
  label,
  name,
  value,
  onChange,
  error,
  hint,
  type = "text",
  ...rest
}: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "name">) {
  return (
    <label className="block text-sm font-medium text-brand-black">
      {label}
      <input
        {...rest}
        type={type}
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        className={`${inputClass} ${error ? "border-red-400" : "border-brand-blue/20"}`}
      />
      {hint && !error && <span className="mt-1 block text-xs font-normal text-brand-black/60">{hint}</span>}
      {error && <span className="mt-1 block text-xs font-normal text-red-700">{error}</span>}
    </label>
  );
}

export function SelectField({
  label,
  value,
  onChange,
  options,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  error?: string;
}) {
  return (
    <label className="block text-sm font-medium text-brand-black">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputClass} bg-brand-white ${error ? "border-red-400" : "border-brand-blue/20"}`}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error && <span className="mt-1 block text-xs font-normal text-red-700">{error}</span>}
    </label>
  );
}

export function CheckboxField({
  label,
  checked,
  onChange,
  error,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  error?: string;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-brand-black">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-[var(--brand-blue)]"
      />
      {label}
      {error && <span className="text-xs text-red-700">({error})</span>}
    </label>
  );
}

// Smazání na dvě kliknutí: první se zeptá, druhé teprve maže.
// Nepoužíváme window.confirm, aby šlo potvrzení zobrazit přímo u řádku.
export function DeleteButton({ onConfirm, label = "Smazat" }: { onConfirm: () => Promise<void> | void; label?: string }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!asking) {
    return (
      <Button variant="danger" onClick={() => setAsking(true)}>
        {label}
      </Button>
    );
  }

  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <span className="text-red-700">Opravdu?</span>
      <Button
        variant="dangerSolid"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await onConfirm();
          setBusy(false);
          setAsking(false);
        }}
      >
        {busy ? "Mažu…" : "Ano, smazat"}
      </Button>
      <Button variant="secondary" disabled={busy} onClick={() => setAsking(false)}>
        Ne
      </Button>
    </span>
  );
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-brand-blue/15 bg-brand-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold text-brand-blue-dark">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function LoadingRow({ text = "Načítám…" }: { text?: string }) {
  return <p className="py-6 text-sm text-brand-black/60">{text}</p>;
}
