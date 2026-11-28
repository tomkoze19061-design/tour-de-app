"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  adminFetch,
  clearSession,
  loadToken,
} from "@/lib/adminSession";

type User = { id: number; username: string };

const NAV = [
  { href: "/admin", label: "Přehled" },
  { href: "/admin/stops", label: "Zastávky" },
  { href: "/admin/lines", label: "Linky" },
  { href: "/admin/trips", label: "Spoje" },
];

// Společný rámec všech stránek administrace (kromě /admin/login).
// Pustí dál jen přihlášeného správce: token ověří na serveru přes
// /api/v1/auth/me. Bez platného tokenu přesměruje na přihlášení.
// Navigace i odhlášení jsou tady, takže jsou na každé stránce.
export default function AdminPanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (!loadToken()) {
      router.replace("/admin/login");
      return;
    }

    let cancelled = false;
    adminFetch("/api/v1/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: User | null) => {
        if (!cancelled && data) setUser(data);
      })
      .catch(() => {
        if (!cancelled) router.replace("/admin/login");
      });

    return () => {
      cancelled = true;
    };
  }, [router]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      // Token zneplatníme i na serveru, ne jen v prohlížeči.
      await fetch("/api/v1/auth/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${loadToken() ?? ""}` },
      });
    } catch {
      // I když server neodpoví, v prohlížeči se odhlásíme.
    }
    clearSession();
    router.replace("/admin/login");
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-16">
        <p className="text-brand-black/70">Ověřuji přihlášení…</p>
      </div>
    );
  }

  return (
    <div>
      <div className="border-b border-brand-blue/15 bg-brand-blue/5">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-3">
          <nav
            aria-label="Administrace"
            className="flex flex-wrap gap-1 text-sm font-medium"
          >
            {NAV.map((item) => {
              const active =
                item.href === "/admin"
                  ? pathname === "/admin"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-lg px-3 py-1.5 transition ${
                    active
                      ? "bg-brand-blue text-brand-white"
                      : "text-brand-blue-dark hover:bg-brand-blue/10"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 text-sm">
            <span className="text-brand-black/70">
              Přihlášen: <span className="font-medium">{user.username}</span>
            </span>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="rounded-lg border border-brand-blue/30 px-3 py-1.5 font-medium text-brand-blue-dark transition hover:bg-brand-blue/10 disabled:opacity-60"
            >
              {loggingOut ? "Odhlašuji…" : "Odhlásit se"}
            </button>
          </div>
        </div>
      </div>

      {children}
    </div>
  );
}
