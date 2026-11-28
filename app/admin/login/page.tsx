"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { loadToken, saveSession } from "@/lib/adminSession";

export default function AdminLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Kdo je už přihlášený (platný token), nemusí se přihlašovat znovu.
  useEffect(() => {
    if (loadToken()) router.replace("/admin");
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!username.trim() || !password) {
      setError("Vyplňte uživatelské jméno i heslo.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          token: string;
          expires_in: number;
        };
        saveSession(data.token, data.expires_in);
        router.replace("/admin");
        return;
      }

      // Jméno necháváme vyplněné, mažeme jen heslo.
      setPassword("");
      setError(
        res.status === 401
          ? "Nesprávné uživatelské jméno nebo heslo."
          : "Přihlášení se nepodařilo. Zkuste to prosím znovu."
      );
    } catch {
      setError("Server je nedostupný. Zkontrolujte připojení a zkuste to znovu.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-sm px-6 py-16">
      <h1 className="text-2xl font-semibold text-brand-blue-dark">
        Přihlášení do administrace
      </h1>
      <p className="mt-2 text-sm text-brand-black/70">
        Správa zastávek, linek a spojů Think different Academy.
      </p>

      <form onSubmit={handleSubmit} className="mt-8 space-y-4" noValidate>
        <div>
          <label
            htmlFor="username"
            className="block text-sm font-medium text-brand-black"
          >
            Uživatelské jméno
          </label>
          <input
            id="username"
            name="username"
            type="text"
            autoComplete="username"
            autoFocus
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="mt-1 w-full rounded-lg border border-brand-blue/20 px-4 py-2 text-brand-black outline-none focus:border-brand-blue"
          />
        </div>

        <div>
          <label
            htmlFor="password"
            className="block text-sm font-medium text-brand-black"
          >
            Heslo
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-lg border border-brand-blue/20 px-4 py-2 text-brand-black outline-none focus:border-brand-blue"
          />
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-brand-blue px-4 py-2 font-medium text-brand-white transition hover:bg-brand-blue-dark disabled:opacity-60"
        >
          {submitting ? "Přihlašuji…" : "Přihlásit se"}
        </button>
      </form>
    </div>
  );
}
