"use client";

// Přihlášení správce na straně prohlížeče.
//
// Token z /api/v1/auth/login si ukládáme do localStorage spolu s časem,
// kdy vyprší. Díky tomu přihlášení přežije obnovení stránky, dokud
// token platí. Server ale token ověřuje vždy sám (/api/v1/auth/me) --
// tady jen šetříme zbytečné dotazy s tokenem, o kterém víme, že prošel.

const STORAGE_KEY = "tda-admin-session";

type StoredSession = { token: string; expiresAt: number };

export function saveSession(token: string, expiresInSeconds: number) {
  const session: StoredSession = {
    token,
    expiresAt: Date.now() + expiresInSeconds * 1000,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Prohlížeč úložiště nepovolil -- přihlášení pak nepřežije obnovení.
  }
}

export function loadToken(): string | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as StoredSession;
    if (typeof session.token !== "string" || session.expiresAt <= Date.now()) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return session.token;
  } catch {
    return null;
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // nic
  }
}

// fetch s přihlašovacím tokenem. Když server odpoví 401 (token prošel
// nebo byl zneplatněn), smažeme ho a pošleme správce na přihlášení.
export async function adminFetch(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const token = loadToken();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const res = await fetch(input, { ...init, headers });
  if (res.status === 401) {
    clearSession();
    window.location.assign("/admin/login");
  }
  return res;
}
